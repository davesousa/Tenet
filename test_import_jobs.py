import json
import subprocess
import tempfile
import threading
import time
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

import server
import workflow


class ImportJobTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.enterContext(patch.object(server, "ROOT", Path(tmp.name).resolve()))
        self.token = str(uuid.uuid4())

    def call(self, action):
        return server.api(dict(action=action, job=self.token))

    def finish(self):
        for _ in range(250):
            state = self.call("importStatus")
            if state["state"] != "running":
                return state
            time.sleep(0.02)
        self.fail("Worker failed to finish")

    def test_reattach_does_not_duplicate(self):
        release = threading.Event()

        def run(*args):
            release.wait(3)
            return {"summary": "ready"}

        with patch.object(server.onboard, "prepare", side_effect=run) as call:
            self.assertEqual(self.call("startImport"), self.call("startImport"))
            self.assertEqual(self.call("importStatus")["state"], "running")
            self.assertTrue(server.import_jobs.busy())
            release.set()
            self.assertEqual(self.finish()["result"]["summary"], "ready")
            self.assertFalse(server.import_jobs.busy())
            self.assertEqual(self.call("startImport")["state"], "ready")
            call.assert_called_once()
            self.call("forgetImport")
            self.assertEqual(self.call("importStatus")["state"], "failed")

    def test_timeout_is_readable(self):
        with (
            patch.object(server, "CODEX", "codex"),
            patch.object(
                server.subprocess,
                "run",
                side_effect=subprocess.TimeoutExpired("command with local paths", 900),
            ) as call,
        ):
            with self.assertRaisesRegex(ValueError, "15 minutes") as exc:
                server.ask("test", workflow.IMPORT)
            self.assertEqual(call.call_args.kwargs["timeout"], 900)
            self.assertNotIn("local paths", str(exc.exception))

    def test_restart_during_review_does_not_rerun(self):
        path = server.ROOT / ".imports" / (self.token + ".json")
        server.atomic(path, json.dumps(dict(state="running")))
        self.assertIn("restarted", self.call("importStatus")["message"])
