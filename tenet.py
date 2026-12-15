"""Manage a single-user Linux installation of Tenet."""

import argparse
import http.client
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time

BASE = Path.home() / ".local/share/tenet"
UNIT = Path.home() / ".config/systemd/user/tenet.service"
CURRENT = BASE / "current"
PREVIOUS = BASE / "previous"
CONFIG = BASE / "config.json"
REPO = BASE / "repo.git"
ORIGIN = "https://github.com/davesousa/Tenet.git"


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def service(*args):
    run("systemctl", "--user", *args)


def git(*args):
    return run("git", "--git-dir", REPO, *args, stdout=subprocess.PIPE).stdout


def lock(name):
    import fcntl

    handle = (BASE / name).open("a")
    try:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        handle.close()
        raise SystemExit("Busy. Let the current request or update finish and retry.")
    return handle


def health(port, release, wait=False):
    deadline = time.monotonic() + (12 if wait else 0)
    while True:
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
        try:
            conn.request("GET", "/health")
            data = json.loads(conn.getresponse().read())
            if data.get("release") != release.name:
                raise ValueError("Unexpected build on this port.")
            conn.request("GET", "/")
            if b"Tenet" not in conn.getresponse().read():
                raise ValueError("Missing Tenet page.")
            return data
        except (OSError, ValueError, http.client.HTTPException):
            if time.monotonic() >= deadline:
                raise
            time.sleep(0.25)
        finally:
            conn.close()


def stage(commit):
    dest = BASE / "releases" / commit
    dest.parent.mkdir(exist_ok=True)
    if not dest.exists():
        with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
            with tarfile.open(fileobj=io.BytesIO(git("archive", commit))) as archive:
                archive.extractall(tmp, filter="data")
            Path(tmp).rename(dest)
    with tempfile.TemporaryDirectory() as home:
        run(
            sys.executable,
            "-B",
            "-m",
            "unittest",
            "-q",
            cwd=dest,
            env={**os.environ, "TENET_HOME": home},
        )
    return dest


def point(link, release):
    temp = link.with_suffix(".next")
    temp.unlink(missing_ok=True)
    temp.symlink_to(release)
    temp.replace(link)


def configure(args):
    if CONFIG.exists():
        return json.loads(CONFIG.read_text())
    if args.command != "install":
        raise SystemExit("Run install first.")
    if UNIT.exists() or UNIT.is_symlink():
        raise SystemExit(f"Existing service at {UNIT}. Inspect it before installing.")
    home = args.data.expanduser().resolve()
    if home.is_relative_to(BASE) or BASE.is_relative_to(home):
        raise SystemExit("Keep project storage separate from the installation.")
    if not 1024 <= args.port <= 65535:
        raise SystemExit("Choose a port between 1024 and 65535.")
    home.mkdir(parents=True, exist_ok=True)
    config = dict(port=args.port, home=str(home))
    UNIT.parent.mkdir(parents=True, exist_ok=True)

    def quote(value):
        return json.dumps(str(value).replace("%", "%%"), ensure_ascii=False)

    UNIT.write_text(f"""[Unit]
Description=Tenet project workspace

[Service]
WorkingDirectory={BASE}/current
ExecStart={quote(sys.executable)} -B server.py
Environment={quote("TENET_HOME=" + str(home))}
Environment=TENET_PORT={args.port}
Environment={quote("TENET_UPDATE_LOCK=" + str(BASE / "requests.lock"))}
Environment={quote("PATH=" + os.environ["PATH"])}
UMask=0077
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
""")
    CONFIG.write_text(json.dumps(config))
    return config


def switch(config, old, new):
    port = config["port"]
    with lock("requests.lock"):
        if old:
            if health(port, old)["busy"]:
                raise SystemExit("AI work in progress. Retry when it finishes.")
            state = Path(config["home"]) / ".state"
            if state.exists():
                backups = BASE / "backups"
                backups.mkdir(exist_ok=True)
                shutil.copytree(state, backups / f"{time.time_ns()}-{old.name[:10]}")
        else:
            service("daemon-reload")
            service("enable", UNIT.name)
        point(CURRENT, new)
        try:
            service("restart", UNIT.name)
            result = health(port, new, wait=True)
        except (Exception, KeyboardInterrupt):
            if old:
                point(CURRENT, old)
                service("reset-failed", UNIT.name)
                service("restart", UNIT.name)
                health(port, old, wait=True)
                print("Restored", old.name)
            else:
                service("disable", "--now", UNIT.name)
                CURRENT.unlink()
            raise
        if old:
            point(PREVIOUS, old)
            print("Previous", old.name)
        report(new, result, port)


def report(release, data, port):
    print(f"Running {release.name} at http://127.0.0.1:{port}/")
    print("Codex CLI found" if data["codex"] else "Codex CLI unavailable")


def manage(args):
    config = configure(args)
    old = CURRENT.resolve(strict=True) if CURRENT.is_symlink() else None
    if args.command == "status" or (args.command == "install" and old):
        if not old:
            raise SystemExit("Installation incomplete. Retry install.")
        return report(old, health(config["port"], old), config["port"])
    if args.command == "rollback":
        if not old or not PREVIOUS.is_symlink() or PREVIOUS.resolve() == old:
            raise SystemExit("No earlier build available.")
        return switch(config, old, PREVIOUS.resolve(strict=True))
    if not REPO.exists():
        run("git", "init", "--bare", "-q", REPO)
    git("fetch", "--no-tags", ORIGIN, "refs/heads/main:refs/heads/main")
    commit = git("rev-parse", "refs/heads/main").decode().strip()
    if old and old.name == commit:
        return report(old, health(config["port"], old), config["port"])
    switch(config, old, stage(commit))


if __name__ == "__main__":
    if not sys.platform.startswith("linux") or sys.version_info < (3, 12):
        raise SystemExit("Use Linux with Python 3.12+ and systemd --user.")
    if os.geteuid() == 0:
        raise SystemExit("Run as the ordinary user who owns your projects.")
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    install = commands.add_parser("install")
    install.add_argument("--port", type=int, default=4318)
    install.add_argument("--data", type=Path, default=Path.home() / "TenetProjects")
    for cmd in ("status", "update", "rollback"):
        commands.add_parser(cmd)
    os.umask(0o077)
    BASE.mkdir(parents=True, exist_ok=True)
    try:
        with lock("deploy.lock"):
            manage(parser.parse_args())
    except (
        OSError,
        ValueError,
        subprocess.CalledProcessError,
        http.client.HTTPException,
    ) as exc:
        sys.exit(f"Tenet command failed. {exc}")
