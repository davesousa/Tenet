import json
import subprocess
import tempfile
import threading
import time
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

import alignment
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

    def test_large_team_alignment_progress_and_single_approval(self):
        p = server.starter("Sample", "Test", "Everyone", "Lean")
        marker = "Owner: Former lead"
        original = p["prd"] = marker + "\n" + ('Résumé "sample"\n' * 26000) + marker
        state = server.create(p)
        path = server.folder(state) / server.PRD
        args = dict(id=state["id"], rev=state["rev"], op="activate", key="main")
        seen = []
        progress = []

        def answer(prompt, schema):
            self.assertLessEqual(len(prompt.encode()), alignment.BATCH_BYTES)
            payload = json.loads(prompt.splitlines()[-1])
            self.assertEqual(payload["team"], p["team"])
            part = payload["fields"].get("brief/prd", "")
            seen.append(part)
            progress.append(self.call("importStatus")["progress"])
            edits = []
            if marker in part:
                edits.append(
                    dict(
                        field="brief/prd",
                        before=marker,
                        after="Owner: Active project lead",
                    )
                )
            return json.dumps(dict(edits=edits, unresolved=[]))

        with patch.object(server, "ask", answer):
            server.api(dict(action="alignTeam", job=self.token, **args))
            status = self.finish()
        self.assertEqual(status["state"], "ready", status.get("message"))
        plan = status["result"]
        self.assertGreater(plan["parts"], 2)
        self.assertEqual("".join(seen), original)
        self.assertIn(f"Part 1 of {len(seen)}", progress[0])
        self.assertEqual(len(plan["edits"]), 2)
        args["edits"] = plan["edits"]
        preview = server.api(dict(action="stackPreview", **args))
        self.assertEqual(path.read_text(encoding="utf8"), original)
        with self.assertRaisesRegex(ValueError, "Review"):
            server.api(dict(action="stack", preview="stale", **args))
        server.api(dict(action="stack", preview=preview["digest"], **args))
        self.assertEqual(
            path.read_text(encoding="utf8"),
            original.replace(marker, "Owner: Active project lead"),
        )

    def test_failed_later_part_never_publishes_partial_edits(self):
        p = server.starter("Sample", "Test", "Everyone", "Lean")
        p["prd"] = "Old assignment" + "x" * 400000
        state = server.create(p)
        first = json.dumps(
            dict(
                edits=[dict(field="brief/prd", before="Old assignment", after="New")],
                unresolved=[],
            )
        )
        with patch.object(
            server, "ask", side_effect=[first, ValueError("Interrupted")]
        ):
            server.api(
                dict(
                    action="alignTeam",
                    job=self.token,
                    id=state["id"],
                    rev=state["rev"],
                    op="activate",
                    key="main",
                )
            )
            status = self.finish()
        self.assertEqual(status["state"], "failed")
        self.assertIn("part 2", status["message"])
        self.assertNotIn("result", status)
        self.assertEqual(
            server.api(dict(action="load", id=state["id"]))["docs"], state["docs"]
        )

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
