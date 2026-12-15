"""Linux integration check. Use a temporary repository, storage and service."""

import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import json
import http.client

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import tenet as t


def exercise(root):
    repo = root / "repo"
    t.BASE = root / "managed"
    t.BASE.mkdir()
    t.CURRENT = t.BASE / "current"
    t.PREVIOUS = t.BASE / "previous"
    t.CONFIG = t.BASE / "config.json"
    t.REPO = t.BASE / "repo.git"
    t.UNIT = root / "tenet-test.service"
    t.ORIGIN = str(repo)
    repo.mkdir()
    source = Path(t.__file__).parent
    for file in [*source.glob("*.py"), source / "models.json"]:
        shutil.copy(file, repo)
    shutil.copytree(source / "web", repo / "web")

    def git(*args):
        return t.run("git", *args, cwd=repo)

    def commit(message):
        git("add", ".")
        git(
            "-c",
            "user.name=Test",
            "-c",
            "user.email=test@example.org",
            "commit",
            "--allow-empty",
            "-qm",
            message,
        )

    git("init", "-qb", "main")
    commit("first")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    home = root / "test data"
    child = None

    def stop():
        if child and child.poll() is None:
            child.terminate()
            child.wait(timeout=5)

    def service(*args):
        nonlocal child
        if args[0] == "restart":
            stop()
            child = subprocess.Popen(
                [sys.executable, "-B", "server.py"],
                cwd=t.CURRENT,
                env={
                    **os.environ,
                    "TENET_HOME": str(home),
                    "TENET_PORT": str(port),
                    "TENET_UPDATE_LOCK": str(t.BASE / "requests.lock"),
                },
            )

    t.service = service

    def command(name):
        t.manage(SimpleNamespace(command=name, port=port, data=home))

    try:
        command("install")
        if shutil.which("systemd-analyze"):
            t.run("systemd-analyze", "--user", "verify", t.UNIT)
        first = t.CURRENT.resolve()
        command("status")
        conn = http.client.HTTPConnection("127.0.0.1", port)
        conn.request(
            "POST",
            "/api",
            '{"action":"load"}',
            {"Content-Type": "application/json", "Origin": f"http://127.0.0.1:{port}"},
        )
        sample = json.loads(conn.getresponse().read())
        conn.close()
        assert Path(sample["path"]).is_relative_to(home)

        def files():
            return {f: f.read_bytes() for f in home.rglob("*") if f.is_file()}

        original = files()
        commit("second")
        with t.lock("requests.lock"):
            try:
                command("update")
            except SystemExit as e:
                assert "Busy" in str(e)
            else:
                raise AssertionError("Update interrupted active work")
        assert first == t.CURRENT.resolve()
        command("update")
        second = t.CURRENT.resolve()
        assert first != second and list((t.BASE / "backups").glob("*/*.json"))
        running = child.pid
        command("update")
        assert running == child.pid
        command("rollback")
        assert t.CURRENT.resolve() == first
        command("update")
        (repo / "web/index.html").write_text("Broken page")
        commit("broken startup")
        try:
            command("update")
        except ValueError as error:
            assert "Missing Tenet" in str(error)
        else:
            raise AssertionError("Expected automatic recovery")
        command("status")
        assert t.PREVIOUS.resolve() == first
        assert t.CURRENT.resolve() == second and files() == original
        print(
            "PASS - install, busy, update, no-op, rollback, recovery, project integrity"
        )
    finally:
        stop()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        exercise(Path(tmp))
