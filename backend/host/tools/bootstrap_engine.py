"""Bind a disposable host probe to a local Docker or Podman Unix socket."""
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
from urllib.parse import quote, unquote, urlsplit


def require(condition, code):
    if not condition:
        raise ValueError(code)


def output(command, code):
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=30, check=True)
    except (OSError, subprocess.SubprocessError) as exc:
        raise ValueError(code) from exc
    return result.stdout.strip()


def json_output(command, code):
    try:
        return json.loads(output(command, code))
    except json.JSONDecodeError as exc:
        raise ValueError(code) from exc


def unix_path(uri):
    require(isinstance(uri, str) and uri.startswith("unix:///"), "LOCAL_UNIX_SOCKET_REQUIRED")
    parsed = urlsplit(uri)
    require(parsed.scheme == "unix" and not parsed.netloc and not parsed.query and not parsed.fragment,
            "LOCAL_UNIX_SOCKET_REQUIRED")
    path = unquote(parsed.path)
    require(path.startswith("/") and not path.startswith("//") and all(ord(c) >= 32 for c in path),
            "LOCAL_UNIX_SOCKET_REQUIRED")
    return path


def socket_path(path):
    require(isinstance(path, str) and path.startswith("/") and not path.startswith("//")
            and all(ord(c) >= 32 for c in path), "LOCAL_UNIX_SOCKET_REQUIRED")
    return Path(path)


def owned_socket(path, owner, *, allow_symlinks=True):
    current = socket_path(path)
    visited = set()
    try:
        # Check any link naming the socket itself. System directory aliases such as
        # macOS /var -> /private/var are ordinary components of the returned path.
        while current not in visited and len(visited) < 40:
            visited.add(current)
            info = current.lstat()
            require(info.st_uid == owner, "PODMAN_SOCKET_OWNER_MISMATCH")
            if not stat.S_ISLNK(info.st_mode):
                require(stat.S_ISSOCK(info.st_mode), "PODMAN_SOCKET_FILE_REQUIRED")
                return current.resolve(strict=True)
            require(allow_symlinks, "PODMAN_MACHINE_SOCKET_MISMATCH")
            current = current.parent / os.readlink(current)
    except (OSError, RuntimeError) as exc:
        raise ValueError("PODMAN_SOCKET_UNAVAILABLE") from exc
    raise ValueError("PODMAN_SOCKET_UNAVAILABLE")


def podman_host(prefix, remote):
    code = "LOCAL_PODMAN_SERVICE_REQUIRED" if remote else "NATIVE_PODMAN_INFO_REQUIRED"
    info = json_output([*prefix, "info", "--format", "json"], code)
    host = info.get("host") if isinstance(info, dict) else None
    require(isinstance(host, dict) and host.get("serviceIsRemote") is remote, code)
    security = host.get("security")
    require(isinstance(security, dict) and type(security.get("rootless")) is bool, code)
    return host


def mac_machine_socket(name):
    require(isinstance(name, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", name), "INVALID_MACHINE_NAME")
    machines = json_output(["podman", "machine", "inspect", name], "PODMAN_MACHINE_INSPECT_FAILED")
    require(isinstance(machines, list) and len(machines) == 1 and isinstance(machines[0], dict),
            "PODMAN_MACHINE_INSPECT_FAILED")
    machine = machines[0]
    require(machine.get("Name") == name and machine.get("State") == "running", "PODMAN_MACHINE_NOT_RUNNING")
    require(type(machine.get("Rootful")) is bool, "PODMAN_MACHINE_INSPECT_FAILED")
    connection = machine.get("ConnectionInfo")
    endpoint = connection.get("PodmanSocket") if isinstance(connection, dict) else None
    require(isinstance(endpoint, dict), "PODMAN_MACHINE_SOCKET_REQUIRED")
    path = endpoint.get("Path")
    original = socket_path(path)
    owner = os.getuid()
    alias = endpoint.get("symlink")
    if alias is None:
        owned_socket(path, owner)
    else:
        try:
            original.lstat()
        except FileNotFoundError:
            # Podman 5.8 substitutes ~/.podman/<name>-api.sock above Darwin's
            # socket length limit. gvproxy unlinks that alias and binds there.
            short_name = name + "-api.sock"
            official_alias = Path.home() / ".podman" / short_name
            require(len(os.fsencode(path)) > 103 and original.name == short_name and original.parent.is_dir()
                    and alias == str(official_alias),
                    "PODMAN_MACHINE_SOCKET_MISMATCH")
            owned_socket(alias, owner, allow_symlinks=False)
        except OSError as exc:
            raise ValueError("PODMAN_SOCKET_UNAVAILABLE") from exc
        else:
            require(owned_socket(path, owner) == owned_socket(alias, owner), "PODMAN_MACHINE_SOCKET_MISMATCH")
        path = alias
    return path, not machine["Rootful"]


def local_engine(engine="docker", machine=None):
    require(engine in ("docker", "podman"), "INVALID_CONTAINER_ENGINE")
    if engine == "docker":
        require(machine is None, "MACHINE_REQUIRES_MACOS_PODMAN")
        require(not os.getenv("DOCKER_HOST") and not os.getenv("DOCKER_CONTEXT"), "LOCAL_DOCKER_REQUIRED")
        require(shutil.which("docker"), "LOCAL_DOCKER_CLI_REQUIRED")
        uri = output(["docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"],
                     "LOCAL_DOCKER_CONTEXT_REQUIRED")
        unix_path(uri)
        prefix = ["docker", "--host", uri]
        output([*prefix, "info", "--format", "{{.ServerVersion}}"], "LOCAL_DOCKER_DAEMON_REQUIRED")
        return prefix

    require(not any(os.getenv(k) for k in ("CONTAINER_HOST", "CONTAINER_CONNECTION", "CONTAINER_PROXY")),
            "PODMAN_REMOTE_OVERRIDE_NOT_ALLOWED")
    require(shutil.which("podman"), "LOCAL_PODMAN_CLI_REQUIRED")
    if sys.platform == "darwin":
        path, rootless = mac_machine_socket("podman-machine-default" if machine is None else machine)
    else:
        require(sys.platform == "linux", "PODMAN_PLATFORM_UNSUPPORTED")
        require(machine is None, "MACHINE_REQUIRES_MACOS_PODMAN")
        host = podman_host(["podman", "--remote=false"], remote=False)
        rootless = host["security"]["rootless"]
        endpoint = host.get("remoteSocket")
        require(isinstance(endpoint, dict) and endpoint.get("exists") is True, "PODMAN_SOCKET_UNAVAILABLE")
        path = endpoint.get("path")
        if isinstance(path, str) and path.startswith("unix:"):
            path = unix_path(path)
        owned_socket(path, os.getuid() if rootless else 0)
    prefix = ["podman", "--url", "unix://" + quote(path, safe="/")]
    require(podman_host(prefix, remote=True)["security"]["rootless"] is rootless, "PODMAN_ROOT_MODE_MISMATCH")
    return prefix


def validated_mysql_command(container, engine_prefix, db):
    require(isinstance(container, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,127}", container),
            "INVALID_CONTAINER")
    require(os.getenv("MYSQL_PWD"), "LOCAL_MIGRATION_CREDENTIAL_REQUIRED")
    require(isinstance(db, str) and re.fullmatch(r"[A-Za-z0-9_]+", db), "INVALID_DATABASE_NAME")
    require(isinstance(engine_prefix, (list, tuple)) and len(engine_prefix) == 3
            and tuple(engine_prefix[:2]) in (("docker", "--host"), ("podman", "--url")),
            "PINNED_LOCAL_ENGINE_REQUIRED")
    unix_path(engine_prefix[2])
    identity = output([*engine_prefix, "container", "inspect", "--format",
                       '{{.Id}} {{index .Config.Labels "wcp.disposable"}}', container], "CONTAINER_INSPECT_FAILED")
    match = re.fullmatch(r"([a-f0-9]{64}) true", identity)
    require(match, "NON_DISPOSABLE_CONTAINER")
    return [*engine_prefix, "exec", "-i", "-e", "MYSQL_PWD", match.group(1), "mysql", "-uroot",
            "--batch", "--skip-column-names", "--default-character-set=utf8mb4", db]
