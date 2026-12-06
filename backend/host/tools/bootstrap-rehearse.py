#!/usr/bin/env python3
"""Rehearse a disabled catalog in a newly created, network-isolated MySQL instance."""
import argparse
import csv
import importlib.util
import json
import os
from pathlib import Path
import re
import secrets
import signal
import subprocess
import sys
import tempfile
import time
import zipfile

from bootstrap_engine import local_engine

HERE = Path(__file__).resolve().parent


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


lookup = load("catalog_lookup", "bootstrap-catalog-lookup.py")
stage = lookup.stage
need = stage.pre.need


def run(args, *, data=None, timeout=30, check=True, env=None, phase=None):
    try:
        return subprocess.run(args, input=data, text=True, capture_output=True,
                              timeout=timeout, check=check, env=env)
    except (OSError, subprocess.SubprocessError) as exc:
        if phase is None:
            raise
        suffix = "_TIMEOUT" if isinstance(exc, subprocess.TimeoutExpired) else "_FAILED"
        raise ValueError(phase + suffix) from exc


def pinned_image(engine_prefix):
    pin = (HERE.parent / "mysql-image.txt").read_text().strip()
    need(re.fullmatch(r"mysql:8\.4@sha256:[0-9a-f]{64}", pin), "INVALID_MYSQL_PIN")
    podman = engine_prefix[0] == "podman"
    image = "docker.io/library/mysql@" + pin.partition("@")[2] if podman else pin
    field = "{{.ID}}" if podman else "{{.Id}}"
    cached = run([*engine_prefix, "image", "inspect", "--format", field, image], check=False)
    if not cached.returncode:
        image_id = cached.stdout.strip()
    elif podman:
        pulled = run([*engine_prefix, "pull", "--quiet", image], timeout=300, check=False, phase="PODMAN_PINNED_IMAGE_PULL")
        need(pulled.returncode == 0, "PODMAN_PINNED_IMAGE_PULL_FAILED")
        image_id = pulled.stdout.strip()
    else:
        run([*engine_prefix, "pull", image], timeout=300, phase="DOCKER_PINNED_IMAGE_PULL")
        return image
    if podman:
        need(re.fullmatch(r"(?:sha256:)?[a-f0-9]{64}", image_id), "PODMAN_PINNED_IMAGE_ID_REQUIRED")
        return image_id.rsplit(":", 1)[-1]
    return image


def wait_for_mysql(engine_prefix, cid):
    for _ in range(90):
        # The official entrypoint runs a socket-only temporary server during initialization.
        pid1 = run([*engine_prefix, "exec", cid, "cat", "/proc/1/comm"], check=False)
        if pid1.stdout.strip() == "mysqld":
            mysql = stage.disposable_mysql_command(cid, engine_prefix=engine_prefix)
            result = run(mysql, data="SELECT VERSION();", check=False)
            if result.returncode == 0:
                need(result.stdout.strip() == "8.4.13", "MYSQL_VERSION_MISMATCH")
                return mysql
        time.sleep(1)
    raise ValueError("MYSQL_START_TIMEOUT")


class DisposalUnconfirmed(Exception):
    """Carries only this run's non-secret container label."""


def remove_owned(engine_prefix, label):
    owned = [*engine_prefix, "container", "ls", "-aq", "--no-trunc", "--filter", "label=" + label]
    try:
        for container in run(owned).stdout.split():
            need(re.fullmatch(r"[0-9a-f]{64}", container), "INVALID_CONTAINER_ID")
            run([*engine_prefix, "rm", "-fv", container], timeout=90)
        need(not run(owned).stdout.strip(), "DISPOSAL_FAILED")
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        raise DisposalUnconfirmed(label) from exc


def rehearse(inspected, supplemental=None, *, engine="docker", machine=None, all_files=None):
    if all_files is not None:
        need(stage.pre.all_sources_passed(inspected[0]), "FULL_SOURCE_AUDIT_REQUIRED")
        supplemental = {path: all_files[path] for path in stage.pre.group.PATHS}
    engine_prefix = local_engine(engine, machine)
    image = pinned_image(engine_prefix)
    label = "wcp.rehearsal=" + secrets.token_hex(16)
    os.environ["MYSQL_PWD"] = secrets.token_hex(32)
    create_env = dict(os.environ, MYSQL_ROOT_PASSWORD=os.environ["MYSQL_PWD"])
    # No host ports or bind mounts. DB files live in the container's temporary memory filesystem.
    try:
        cid = run([*engine_prefix, "create", "--pull=never", "--init=false", "--network=none", "--log-driver=none",
                   "--tmpfs", "/var/lib/mysql:rw,nosuid,nodev,size=1536m", "--label", "wcp.disposable=true",
                   "--label", label, "-e", "MYSQL_ROOT_PASSWORD", "-e", "MYSQL_DATABASE=" + stage.DB,
                   image, "--skip-networking"], env=create_env, phase="CONTAINER_CREATE").stdout.strip()
        need(re.fullmatch(r"[a-f0-9]{64}", cid), "INVALID_CONTAINER_ID")
        run([*engine_prefix, "start", cid], phase="CONTAINER_START")
        mysql = wait_for_mysql(engine_prefix, cid)
        run(mysql, data=(HERE / "bootstrap-staging-candidate.sql").read_text(), phase="CATALOG_SCHEMA")
        tenant, version = 91001, "private-rehearsal-v1"
        first = stage.persist(cid, tenant, version, inspected, engine_prefix=engine_prefix)
        replay = stage.persist(cid, tenant, version, inspected, engine_prefix=engine_prefix)
        need(first == replay, "REPLAY_MISMATCH")
        samples = 0
        counts = inspected[0]["catalogAudit"]["records"]
        for catalog, count in counts.items():
            if count:
                for number in sorted({1, count}):
                    receipt = lookup.verify(cid, tenant, version, inspected, catalog, number, engine_prefix=engine_prefix)
                    need(receipt["candidateId"] == first["candidateId"], "READBACK_ID_MISMATCH")
                    samples += 1
        result = dict(first, archiveSha256=inspected[0]["archiveSha256"], packageRecords=inspected[0]["records"],
                      mysqlVersion="8.4.13", replayMatched=True, sourceRowsSpotChecked=samples)
        if supplemental is not None:
            import bootstrap_group25_stage
            run(mysql, data=(HERE / "bootstrap-group25-staging.sql").read_text(), phase="GROUP25_SCHEMA")
            group = bootstrap_group25_stage.persist(cid, tenant, version, inspected, supplemental, engine_prefix=engine_prefix)
            need(group["candidateId"] == first["candidateId"] and
                 group["manifestSha256"] == first["manifestSha256"], "GROUP_PARENT_MISMATCH")
            expected = inspected[0]["group25Audit"]
            need(group["fileCount"] == expected["files"] and group["recordCount"] == expected["records"],
                 "GROUP_COUNT_MISMATCH")
            need(group == bootstrap_group25_stage.persist(cid, tenant, version, inspected, supplemental, engine_prefix=engine_prefix),
                 "GROUP_REPLAY_MISMATCH")
            result["group25"] = dict(group, replayMatched=True)
        if all_files is not None:
            import bootstrap_remaining_stage
            run(mysql, data=(HERE / "bootstrap-remaining-staging.sql").read_text(), phase="REMAINING_SCHEMA")
            remaining = bootstrap_remaining_stage.persist(cid, tenant, version, inspected, all_files,
                                                         engine_prefix=engine_prefix)
            need(remaining == bootstrap_remaining_stage.persist(cid, tenant, version, inspected, all_files,
                                                                engine_prefix=engine_prefix), "REMAINING_REPLAY_MISMATCH")
            need(remaining["candidateId"] == first["candidateId"]
                 and remaining["manifestSha256"] == first["manifestSha256"], "REMAINING_PARENT_MISMATCH")
            total = first["catalogRecords"] + group["recordCount"] + remaining["recordCount"]
            need(total == result["packageRecords"] and len(counts) + group["fileCount"] + remaining["fileCount"]
                 == first["fileMetadataCount"], "FULL_STAGING_COVERAGE_MISMATCH")
            result.update(remaining=dict(remaining, replayMatched=True), stagedRecords=total,
                          sourceCoverage=inspected[0]["sourceCoverage"], preflightStatus=inspected[0]["status"],
                          status="ALL_SOURCES_STAGED_DISABLED")
    finally:
        # Find only this invocation, including a create interrupted before its ID was returned.
        remove_owned(engine_prefix, label)
    return dict(result, engine=engine, disposableContainerRemoved=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--authorized-local-use", metavar="ZIP", type=Path)
    mode.add_argument("--synthetic-check", action="store_true", help="use only the generated regression fixture")
    scope = parser.add_mutually_exclusive_group()
    scope.add_argument("--group25", action="store_true", help="also stage and replay the twelve supplement sources")
    scope.add_argument("--all-sources", action="store_true", help="stage and replay all 38 sources, preserving quarantine and roles")
    parser.add_argument("--engine", choices=("docker", "podman"), default="docker")
    parser.add_argument("--podman-machine", help="local macOS Podman machine name (default: podman-machine-default)")
    opts = parser.parse_args()
    if opts.podman_machine and opts.engine != "podman":
        parser.error("--podman-machine requires --engine podman")
    try:
        supplemental = all_files = None
        if opts.synthetic_check:
            with tempfile.TemporaryDirectory() as directory:
                if opts.all_sources:
                    from bootstrap_all_sources_fixture import synthetic_candidate
                    inspected, all_files = synthetic_candidate(directory)
                elif opts.group25:
                    from bootstrap_group25_scale_fixture import synthetic_candidate
                    inspected, supplemental = synthetic_candidate(directory)
                else:
                    fixture = load("staging_fixture", "test-bootstrap-stage.py")
                    inspected = fixture.candidate(directory)
            source = "SYNTHETIC"
        else:
            if opts.all_sources:
                inspected, all_files = stage.pre.inspect_all_candidate(opts.authorized_local_use, stage.pre.private_inventory())
            elif opts.group25:
                inspected, supplemental = stage.pre.inspect_group25_candidate(opts.authorized_local_use,
                                                                              stage.pre.private_inventory())
            else:
                inspected = stage.inspect_private_candidate(opts.authorized_local_use)
            source = "PINNED_PRIVATE_ZIP"
        if not opts.all_sources:
            need(inspected[0]["status"] == "PREFLIGHT_PASS" and
                 inspected[0]["catalogAudit"]["status"] == "CATALOG_RELATION_PASS", "SOURCE_RELATION_BLOCKED")
        result = rehearse(inspected, supplemental, engine=opts.engine, machine=opts.podman_machine, all_files=all_files)
        print(json.dumps(dict(result, source=source), sort_keys=True))
    except DisposalUnconfirmed as exc:
        print(json.dumps({"status": "BLOCKED", "code": "DISPOSAL_UNCONFIRMED", "containerLabel": str(exc)}),
              file=sys.stderr)
        return 1
    except (OSError, ValueError, TypeError, KeyError, csv.Error, zipfile.BadZipFile, subprocess.SubprocessError,
            RuntimeError, EOFError, NotImplementedError) as exc:
        code = str(exc) if re.fullmatch(r"[A-Z][A-Z0-9_]*", str(exc)) else "REHEARSAL_FAILED"
        print(json.dumps({"status": "BLOCKED", "code": code}), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    def terminate(_signum, _frame):
        raise SystemExit(143)
    signal.signal(signal.SIGTERM, terminate)
    sys.exit(main())
