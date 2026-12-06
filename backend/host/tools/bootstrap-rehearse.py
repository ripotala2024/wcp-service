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
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import zipfile

HERE = Path(__file__).resolve().parent


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


lookup = load("catalog_lookup", "bootstrap-catalog-lookup.py")
stage = lookup.stage
need = stage.pre.need


def run(args, *, data=None, timeout=30, check=True, env=None):
    return subprocess.run(args, input=data, text=True, capture_output=True,
                          timeout=timeout, check=check, env=env)


def local_docker():
    need(not os.getenv("DOCKER_HOST") and not os.getenv("DOCKER_CONTEXT"), "LOCAL_DOCKER_REQUIRED")
    need(shutil.which("docker"), "LOCAL_DOCKER_CLI_REQUIRED")
    context = run(["docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], check=False)
    need(context.returncode == 0, "LOCAL_DOCKER_CONTEXT_REQUIRED")
    endpoint = context.stdout.strip()
    need(endpoint.startswith("unix:///"), "LOCAL_DOCKER_REQUIRED")
    docker = ["docker", "--host", endpoint]
    need(run([*docker, "info", "--format", "{{.ServerVersion}}"], check=False).returncode == 0,
         "LOCAL_DOCKER_DAEMON_REQUIRED")
    return docker


def wait_for_mysql(docker, cid):
    for _ in range(90):
        # The official entrypoint runs a socket-only temporary server during initialization.
        pid1 = run([*docker, "exec", cid, "cat", "/proc/1/comm"], check=False)
        if pid1.stdout.strip() == "mysqld":
            mysql = stage.disposable_mysql_command(cid)
            result = run(mysql, data="SELECT VERSION();", check=False)
            if result.returncode == 0:
                need(result.stdout.strip() == "8.4.13", "MYSQL_VERSION_MISMATCH")
                return mysql
        time.sleep(1)
    raise ValueError("MYSQL_START_TIMEOUT")


class DisposalUnconfirmed(Exception):
    """Carries only this run's non-secret Docker label."""


def remove_owned(docker, label):
    owned = [*docker, "container", "ls", "-aq", "--no-trunc", "--filter", "label=" + label]
    try:
        for container in run(owned).stdout.split():
            need(re.fullmatch(r"[0-9a-f]{64}", container), "INVALID_CONTAINER_ID")
            run([*docker, "rm", "-fv", container], timeout=90)
        need(not run(owned).stdout.strip(), "DISPOSAL_FAILED")
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        raise DisposalUnconfirmed(label) from exc


def rehearse(inspected, supplemental=None):
    docker = local_docker()
    image = (HERE.parent / "mysql-image.txt").read_text().strip()
    need(re.fullmatch(r"mysql:8\.4@sha256:[0-9a-f]{64}", image), "INVALID_MYSQL_PIN")
    if run([*docker, "image", "inspect", "--format", "{{.Id}}", image], check=False).returncode:
        run([*docker, "pull", image], timeout=300)
    label = "wcp.rehearsal=" + secrets.token_hex(16)
    os.environ["MYSQL_PWD"] = secrets.token_hex(32)
    create_env = dict(os.environ, MYSQL_ROOT_PASSWORD=os.environ["MYSQL_PWD"])
    # No host ports or bind mounts. DB files live in the container's temporary memory filesystem.
    try:
        cid = run([*docker, "create", "--pull=never", "--network=none", "--log-driver=none",
                   "--tmpfs", "/var/lib/mysql:rw,nosuid,nodev,size=1536m", "--label", "wcp.disposable=true",
                   "--label", label, "-e", "MYSQL_ROOT_PASSWORD", "-e", "MYSQL_DATABASE=" + stage.DB,
                   image, "--skip-networking"], env=create_env).stdout.strip()
        need(re.fullmatch(r"[a-f0-9]{64}", cid), "INVALID_CONTAINER_ID")
        run([*docker, "start", cid])
        mysql = wait_for_mysql(docker, cid)
        run(mysql, data=(HERE / "bootstrap-staging-candidate.sql").read_text())
        tenant, version = 91001, "private-rehearsal-v1"
        first = stage.persist(cid, tenant, version, inspected)
        replay = stage.persist(cid, tenant, version, inspected)
        need(first == replay, "REPLAY_MISMATCH")
        samples = 0
        counts = inspected[0]["catalogAudit"]["records"]
        for catalog, count in counts.items():
            if count:
                for number in sorted({1, count}):
                    receipt = lookup.verify(cid, tenant, version, inspected, catalog, number)
                    need(receipt["candidateId"] == first["candidateId"], "READBACK_ID_MISMATCH")
                    samples += 1
        result = dict(first, archiveSha256=inspected[0]["archiveSha256"], packageRecords=inspected[0]["records"],
                      mysqlVersion="8.4.13", replayMatched=True, sourceRowsSpotChecked=samples)
        if supplemental is not None:
            import bootstrap_group25_stage
            run(mysql, data=(HERE / "bootstrap-group25-staging.sql").read_text())
            group = bootstrap_group25_stage.persist(cid, tenant, version, inspected, supplemental)
            need(group["candidateId"] == first["candidateId"] and
                 group["manifestSha256"] == first["manifestSha256"], "GROUP_PARENT_MISMATCH")
            expected = inspected[0]["group25Audit"]
            need(group["fileCount"] == expected["files"] and group["recordCount"] == expected["records"],
                 "GROUP_COUNT_MISMATCH")
            need(group == bootstrap_group25_stage.persist(cid, tenant, version, inspected, supplemental),
                 "GROUP_REPLAY_MISMATCH")
            result["group25"] = dict(group, replayMatched=True)
    finally:
        # Find only this invocation, including a create interrupted before its ID was returned.
        remove_owned(docker, label)
    return dict(result, disposableContainerRemoved=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--authorized-local-use", metavar="ZIP", type=Path)
    mode.add_argument("--synthetic-check", action="store_true", help="use only the generated regression fixture")
    parser.add_argument("--group25", action="store_true", help="also stage and replay the twelve supplement sources")
    opts = parser.parse_args()
    try:
        supplemental = None
        if opts.synthetic_check:
            with tempfile.TemporaryDirectory() as directory:
                if opts.group25:
                    from bootstrap_group25_scale_fixture import synthetic_candidate
                    inspected, supplemental = synthetic_candidate(directory)
                else:
                    fixture = load("staging_fixture", "test-bootstrap-stage.py")
                    inspected = fixture.candidate(directory)
            source = "SYNTHETIC"
        else:
            if opts.group25:
                inspected, supplemental = stage.pre.inspect_group25_candidate(opts.authorized_local_use,
                                                                              stage.pre.private_inventory())
            else:
                inspected = stage.inspect_private_candidate(opts.authorized_local_use)
            source = "PINNED_PRIVATE_ZIP"
        need(inspected[0]["status"] == "PREFLIGHT_PASS" and
             inspected[0]["catalogAudit"]["status"] == "CATALOG_RELATION_PASS", "SOURCE_RELATION_BLOCKED")
        result = rehearse(inspected, supplemental)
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
