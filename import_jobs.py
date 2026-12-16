"""One concurrent import review per request ID. Never create the project here."""

import json
import re
import threading
import time

_lock = threading.Lock()
_running = set()


def busy():
    with _lock:
        return bool(_running)


def handle(root, body, atomic, prepare, *, report_progress=False):
    token = body.get("job", "")
    if not re.fullmatch(r"[a-f0-9-]{36}", token):
        raise ValueError("Invalid import reference.")
    path = root / ".imports" / (token + ".json")

    def write(data):
        atomic(path, json.dumps(data, ensure_ascii=False))

    def progress(message):
        with _lock:
            write({**state, "progress": message})

    def run():
        try:
            result = prepare(progress) if report_progress else prepare()
            status = dict(state="ready", result=result)
        except ValueError as e:
            status = dict(state="failed", message=str(e))
        except Exception:
            status = dict(
                state="failed",
                message="The review stopped before a complete draft was returned. Your source files are unchanged. Check your Codex connection and retry.",
            )
        with _lock:
            try:
                write(status)
            finally:
                _running.discard(path)

    with _lock:
        if body["action"] == "forgetImport":
            if path not in _running:
                path.unlink(missing_ok=True)
            return {}
        if path.exists():
            state = json.loads(path.read_bytes())
            if state["state"] == "running" and path not in _running:
                return dict(
                    state="failed",
                    message="The local server restarted during review. Retry with your saved selections.",
                )
            return state
        if body["action"] != "startImport":
            return dict(
                state="failed",
                message="The review could not be found. Retry with your saved selections.",
            )
        state = dict(state="running", started=time.time())
        write(state)
        _running.add(path)
        threading.Thread(target=run, daemon=True).start()
        return state
