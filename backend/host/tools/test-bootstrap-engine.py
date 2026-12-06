"""Host-side engine selection and exact container identity, using local Unix sockets."""
from contextlib import ExitStack
import json
import os
from pathlib import Path
import socket
import stat
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import quote

import bootstrap_engine as engine


def host_info(rootless, *, remote, path=None):
    host = {"serviceIsRemote": remote, "security": {"rootless": rootless}}
    if path is not None:
        host["remoteSocket"] = {"exists": True, "path": path}
    return json.dumps({"host": host})


class EngineTest(unittest.TestCase):
    def socket_file(self, path):
        try:
            self.stack.enter_context(socket.socket(socket.AF_UNIX)).bind(str(path))
        except PermissionError:
            # Some Linux test sandboxes permit a socket inode but prohibit socket().
            # These tests verify identity and ownership without sending any traffic.
            os.mknod(path, stat.S_IFSOCK | 0o600)

    def setUp(self):
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        self.stack.enter_context(patch.dict(os.environ, {"MYSQL_PWD": "private-fixture"}, clear=True))
        self.stack.enter_context(patch.object(engine.shutil, "which", return_value="/usr/bin/fixture"))
        self.directory = Path(self.stack.enter_context(tempfile.TemporaryDirectory())).resolve()
        self.path = self.directory / "machine api.sock"
        self.socket_file(self.path)
        self.cid = "a" * 64

    def machine(self, *, rootful=False, alias=None):
        endpoint = {"Path": str(self.path)}
        if alias is not None:
            endpoint["symlink"] = str(alias)
        return {"Name": "fixture", "State": "running", "Rootful": rootful,
                "ConnectionInfo": {"PodmanSocket": endpoint}}

    def test_docker_context_and_id_are_pinned(self):
        uri = "unix:///tmp/docker.sock"
        with patch.object(engine, "output", side_effect=[uri, "28", self.cid + " true"]) as run:
            prefix = engine.local_engine()
            command = engine.validated_mysql_command("fixture", prefix, "wcp_bootstrap_staging_probe")
        self.assertEqual(prefix, ["docker", "--host", uri])
        self.assertEqual(run.call_args_list[1].args[0][:4], [*prefix, "info"])
        self.assertEqual(run.call_args_list[2].args[0][:5], [*prefix, "container", "inspect"])
        self.assertEqual(command[:9], [*prefix, "exec", "-i", "-e", "MYSQL_PWD", self.cid, "mysql"])
        self.assertNotIn("private-fixture", command)
        self.assertNotIn("fixture", command)

    def test_mac_inspects_named_running_machine_and_uses_short_socket_alias(self):
        alias = self.directory / "short.sock"
        alias.symlink_to(self.path)
        with patch.object(engine.sys, "platform", "darwin"), patch.object(engine, "output", side_effect=[
            json.dumps([self.machine(rootful=True, alias=alias)]), host_info(False, remote=True), self.cid + " true",
        ]) as run:
            prefix = engine.local_engine("podman", machine="fixture")
            command = engine.validated_mysql_command("staging", prefix, "wcp_bootstrap_staging_probe")
        self.assertEqual(run.call_args_list[0].args[0], ["podman", "machine", "inspect", "fixture"])
        self.assertEqual(prefix, ["podman", "--url", "unix://" + str(alias)])
        self.assertEqual(run.call_args_list[1].args[0], [*prefix, "info", "--format", "json"])
        self.assertEqual(command[:9], [*prefix, "exec", "-i", "-e", "MYSQL_PWD", self.cid, "mysql"])

    def test_mac_rejects_wrong_machine_state_conflicting_root_mode_and_different_socket(self):
        with patch.object(engine.sys, "platform", "darwin"):
            for update in ({"Name": "other"}, {"State": "stopped"}):
                with patch.object(engine, "output", return_value=json.dumps([{**self.machine(), **update}])), \
                     self.assertRaisesRegex(ValueError, "MACHINE_NOT_RUNNING"):
                    engine.local_engine("podman", machine="fixture")
            with patch.object(engine, "output", side_effect=[json.dumps([self.machine()]), host_info(False, remote=True)]), \
                 self.assertRaisesRegex(ValueError, "ROOT_MODE_MISMATCH"):
                engine.local_engine("podman", machine="fixture")
            other = self.directory / "other.sock"
            self.socket_file(other)
            with patch.object(engine, "output", return_value=json.dumps([self.machine(alias=other)])), \
                 self.assertRaisesRegex(ValueError, "SOCKET_MISMATCH"):
                engine.local_engine("podman", machine="fixture")

    def test_linux_discovers_native_rootless_socket_and_binds_explicit_remote_client(self):
        with patch.object(engine.sys, "platform", "linux"), patch.object(engine, "output", side_effect=[
            host_info(True, remote=False, path=str(self.path)), host_info(True, remote=True),
        ]) as run:
            prefix = engine.local_engine("podman")
        self.assertEqual(run.call_args_list[0].args[0], ["podman", "--remote=false", "info", "--format", "json"])
        self.assertEqual(prefix, ["podman", "--url", "unix://" + quote(str(self.path))])
        self.assertEqual(run.call_args_list[1].args[0], [*prefix, "info", "--format", "json"])

    def test_linux_rootful_socket_owner_and_server_mode(self):
        uri = "unix:///run/podman/podman.sock"
        with patch.object(engine.sys, "platform", "linux"), patch.object(engine, "owned_socket") as ownership, \
             patch.object(engine, "output", side_effect=[host_info(False, remote=False, path=uri),
                                                         host_info(False, remote=True)]):
            self.assertEqual(engine.local_engine("podman"), ["podman", "--url", uri])
        ownership.assert_called_once_with("/run/podman/podman.sock", 0)

    def test_remote_overrides_and_invalid_socket_rejected_before_connecting(self):
        for runtime, variable in (("docker", "DOCKER_HOST"), ("docker", "DOCKER_CONTEXT"),
                                  ("podman", "CONTAINER_HOST"), ("podman", "CONTAINER_CONNECTION"),
                                  ("podman", "CONTAINER_PROXY")):
            with self.subTest(variable=variable), patch.dict(os.environ, {variable: "remote"}), \
                 patch.object(engine, "output") as run, self.assertRaises(ValueError):
                engine.local_engine(runtime)
            run.assert_not_called()
        with patch.object(engine.sys, "platform", "linux"):
            for path in ("ssh://fixture/run/podman/podman.sock", "unix://remote/path", "/does-not-exist"):
                with patch.object(engine, "output", return_value=host_info(True, remote=False, path=path)) as run, \
                     self.assertRaises(ValueError):
                    engine.local_engine("podman")
                self.assertEqual(run.call_count, 1)
        file_path = self.directory / "ordinary-file"
        file_path.write_text("fixture")
        with self.assertRaisesRegex(ValueError, "SOCKET_FILE_REQUIRED"):
            engine.owned_socket(str(file_path), os.getuid())
        with self.assertRaisesRegex(ValueError, "SOCKET_OWNER_MISMATCH"):
            engine.owned_socket(str(self.path), os.getuid() + 1)

    def test_both_engines_reject_non_disposable_or_ambiguous_container(self):
        for engine_name, flag in (("docker", "--host"), ("podman", "--url")):
            for response in [self.cid + " false", "abc true", self.cid + " true\n" + self.cid + " true"]:
                with patch.object(engine, "output", return_value=response), \
                     self.assertRaisesRegex(ValueError, "NON_DISPOSABLE_CONTAINER"):
                    engine.validated_mysql_command("fixture", [engine_name, flag, "unix:///tmp/local.sock"], "fixture")
            with self.assertRaisesRegex(ValueError, "LOCAL_UNIX_SOCKET_REQUIRED"):
                engine.validated_mysql_command("fixture", [engine_name, flag, "tcp://127.0.0.1:2375"], "fixture")


if __name__ == "__main__":
    unittest.main()
