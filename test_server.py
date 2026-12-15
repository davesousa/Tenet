import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.enterContext(patch.object(server, "ROOT", Path(tmp.name).resolve()))
        self.sample = server.api({"action": "load"})
        self.file = Path(self.sample["path"]) / server.RULES

    def update(self, state, action="save", **data):
        return server.api(
            dict(action=action, id=state["id"], rev=state["rev"], p=state["p"], **data)
        )

    def test_unrelated_change_preserves_outside_edit(self):
        original = self.file.read_bytes()
        self.sample["p"]["team"][2]["model"] = "Custom"
        result = self.update(self.sample)
        self.assertIn("Custom", result["docs"]["docs/TEAM.md"])
        self.assertIn(server.RULES, result["pending"])
        self.assertEqual(original, self.file.read_bytes())
        result["p"]["rules"].pop()
        with self.assertRaisesRegex(ValueError, "external edits"):
            self.update(result)
        self.assertEqual(original, self.file.read_bytes())

    def test_restore_then_new_external_edit_blocks_stale_form(self):
        result = self.update(self.sample, "resolve", file=server.RULES, accept=False)
        self.assertEqual({}, result["pending"])
        self.assertEqual(
            result["docs"][server.RULES], self.file.read_text(encoding="utf8")
        )
        self.file.write_text("changed", encoding="utf8")
        with self.assertRaisesRegex(ValueError, "Files changed"):
            self.update(result)
        self.assertEqual("changed", self.file.read_text(encoding="utf8"))
        state = server.api({"action": "load"})
        with self.assertRaises(ValueError):
            self.update(state, "resolve", file=server.RULES, accept=True)

    def test_accept_imports_rule(self):
        result = self.update(self.sample, "resolve", file=server.RULES, accept=True)
        self.assertEqual(3, len(result["p"]["rules"]))
        self.assertFalse(result["pending"])
        self.assertIn("Always", result["p"]["rules"][-1]["text"])

    def test_cycle_is_rejected(self):
        team = self.sample["p"]["team"]
        team[1]["parent"] = team[4]["id"]
        with self.assertRaisesRegex(ValueError, "Reporting"):
            self.update(self.sample)

    def test_inheritance_and_explicit_thinking(self):
        p = self.sample["p"]
        self.assertEqual(p["team"][0]["harness"], "Inherit")
        self.assertEqual(p["team"][-1]["thinking"], "Inherit")
        p["team"][2]["thinking"] = "high"
        docs = self.update(self.sample)["docs"]
        self.assertIn("parent chat's actual", docs["docs/TEAM.md"])
        self.assertIn("thinking: high", docs["docs/TEAM.md"])
        self.assertIn("Keep the active chat", docs["HANDOFF.md"])
        p["team"][0]["model"] = "gpt-6.3-astra"
        with self.assertRaises(ValueError):
            self.update(self.sample)

    def test_review_waits_for_approval_and_rechecks_disk(self):
        original = self.file.read_text(encoding="utf8")
        answer = {
            "line": 7,
            "answer": "Overbroad",
            "recommendation": "remove",
            "replacement": "",
            "question": "Only checkout?",
        }
        with patch.object(server, "ask", return_value=json.dumps(answer)):
            response = self.update(
                self.sample, "ask", file=server.RULES, question="Audit"
            )
        self.assertEqual(response["recommendation"], "remove")
        self.assertEqual(self.file.read_text(encoding="utf8"), original)
        self.file.write_text(original + "\nMore context", encoding="utf8")
        with self.assertRaisesRegex(ValueError, "Files changed"):
            self.update(
                self.sample,
                "approve",
                file=server.RULES,
                revision=self.sample["docs"][server.RULES],
            )

    def test_approved_proposal_updates_rules_and_history(self):
        text = self.file.read_text(encoding="utf8").replace(
            "[Project] Always request design approval for every change.",
            "[Checkout] Review the screen before launch.",
        )
        result = self.update(self.sample, "approve", file=server.RULES, revision=text)
        self.assertEqual(result["p"]["rules"][-1]["scope"], "Checkout")
        self.assertFalse(result["pending"])
        self.assertIn("Always request", result["history"][0]["changes"][server.RULES])
        self.assertEqual(self.file.read_text(encoding="utf8"), text)
        with self.assertRaises(ValueError):
            self.update(result, "approve", file="AGENTS.md", revision="Unexpected")

    def test_model_catalog(self):
        models = server.api({"action": "catalog"})
        self.assertTrue(models["Codex CLI"])
        self.assertTrue(models["Claude Code"])
        for m in models["OpenCode"]:
            self.assertTrue(
                m["id"].startswith("vercel/meta/muse-ember")
                or (
                    "pareto" in m["label"].lower()
                    and m["id"].startswith("vercel/deepseek/")
                )
            )

    def test_projects_are_separate(self):
        result = server.api(
            {
                "action": "create",
                "name": "Atlas",
                "goal": "Test",
                "audience": "QA",
                "size": "Lean",
            }
        )
        self.assertNotEqual(result["path"], self.sample["path"])
        self.assertFalse(result["pending"])
        self.assertEqual(2, len(result["projects"]))
        self.assertEqual(6, len(result["docs"]))
        note = Path(result["path"]) / "docs/notes/test.md"
        note.write_text("New file")
        loaded = server.api({"action": "load", "id": result["id"]})
        self.assertIn("docs/notes/test.md", loaded["pending"])
        self.assertEqual(
            self.sample["pending"],
            server.api({"action": "load", "id": self.sample["id"]})["pending"],
        )


if __name__ == "__main__":
    unittest.main()
