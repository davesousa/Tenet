import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server


class WorkspaceTests(unittest.TestCase):
    def test_diff_separates_final_lines_without_trailing_newlines(self):
        text = server.diffs({"file": "old"}, {"file": "new"})["file"]
        self.assertIn("\n-old\n", text)
        self.assertIn("\n+new\n", text)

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

    def legacy_project(self):
        p = server.starter("Earlier project", "Example", "Users", "Solo")
        del p["focusedHandoff"]
        legacy = server.create(p)
        return server.api(dict(action="load", id=legacy["id"]))

    def test_new_project_uses_focused_startup(self):
        self.assertIn(server.FOCUSED_STARTUP, self.sample["docs"]["HANDOFF.md"])
        self.assertIsNone(self.sample["startupOption"])

    def test_startup_option_is_scoped_previewed_and_persists(self):
        state = self.legacy_project()
        handoff = Path(state["path"]) / "HANDOFF.md"
        old = handoff.read_text(encoding="utf8")
        self.assertIn(server.DEFAULT_STARTUP, old)
        self.assertEqual(state["startupOption"], server.FOCUSED_STARTUP)
        state["p"]["focusedHandoff"] = True
        preview = self.update(state, "savePreview")["changes"]
        self.assertEqual(set(preview), {"HANDOFF.md"})
        with self.assertRaisesRegex(ValueError, "Review"):
            self.update(state)
        self.assertEqual(handoff.read_text(encoding="utf8"), old)
        state["p"]["rules"][0]["text"] = "Review checkout once"
        with self.assertRaisesRegex(ValueError, "Review"):
            self.update(state, preview=preview)
        preview = self.update(state, "savePreview")["changes"]
        self.assertEqual(set(preview), {"HANDOFF.md", server.RULES})
        saved = self.update(state, preview=preview, source="audit")
        self.assertIsNone(saved["startupOption"])
        self.assertEqual(
            handoff.read_text(encoding="utf8"),
            old.replace(server.DEFAULT_STARTUP, server.FOCUSED_STARTUP),
        )
        saved["p"]["team"][0]["name"] = "Project lead"
        result = self.update(saved)
        self.assertIn(server.FOCUSED_STARTUP, result["docs"]["HANDOFF.md"])
        self.assertIn(
            server.FOCUSED_STARTUP, server.render(self.sample["p"])["HANDOFF.md"]
        )

    def test_handoff_preview_blocks_external_edits(self):
        state = self.legacy_project()
        state["p"]["focusedHandoff"] = True
        preview = self.update(state, "savePreview")["changes"]
        path = Path(state["path"]) / "HANDOFF.md"
        path.write_text("External instructions", encoding="utf8")
        with self.assertRaisesRegex(ValueError, "Files changed"):
            self.update(state, preview=preview)
        self.assertEqual(path.read_text(encoding="utf8"), "External instructions")

    def test_review_before_writing_rules(self):
        state = self.update(self.sample, "resolve", file=server.RULES, accept=False)
        original = self.file.read_bytes()
        state["p"]["rules"][0]["text"] = "Review checkout once"
        preview = self.update(state, "savePreview")["changes"]
        self.assertEqual(set(preview), {server.RULES})
        self.assertIn("Review checkout once", preview[server.RULES])
        self.assertEqual(self.file.read_bytes(), original)
        with self.assertRaisesRegex(ValueError, "Review"):
            self.update(state, preview={})
        self.assertEqual(self.file.read_bytes(), original)
        saved = self.update(state, preview=preview, source="audit")
        self.assertEqual(saved["history"][0]["changes"], preview)
        self.assertEqual(saved["history"][0]["title"], "Approved rule audit edits")
        self.assertEqual(saved["rev"], state["rev"] + 1)

    def test_preview_preserves_unrelated_changes_and_rechecks_on_save(self):
        state = self.sample
        original = self.file.read_bytes()
        state["p"]["prd"] += "\nClarified brief"
        changes = self.update(state, "savePreview")["changes"]
        self.assertEqual(set(changes), {server.PRD})
        self.assertEqual(self.file.read_bytes(), original)
        path = self.file.parent.parent / server.PRD
        path.write_text("Changed during review", encoding="utf8")
        with self.assertRaisesRegex(ValueError, "Files changed"):
            self.update(state, preview=changes)
        self.assertEqual(path.read_text(encoding="utf8"), "Changed during review")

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

    def test_long_rule_approval_round_trips_and_invalid_edits_leave_files_intact(self):
        original = self.file.read_bytes()
        lines = self.sample["docs"][server.RULES].split("\n")
        lines[2] = "- [" + "x" * 250 + "] Test — Example"
        with self.assertRaisesRegex(ValueError, "Rule 1.*scope"):
            self.update(
                self.sample, "approve", file=server.RULES, revision="\n".join(lines)
            )
        self.assertEqual(self.file.read_bytes(), original)
        wording = "Review each assigned part and verify the result. " * 7 + "Report."
        reason = "Source notes from the checkout review. " * 8 + "Approved."
        lines[2] = f"- [Coordination] {wording} — {reason}"
        result = self.update(
            self.sample, "approve", file=server.RULES, revision="\n".join(lines)
        )
        reloaded = server.api(dict(action="load", id=result["id"]))
        self.assertEqual(
            reloaded["p"]["rules"][0],
            dict(scope="Coordination", text=wording, why=reason),
        )
        self.assertEqual(server.render(reloaded["p"])[server.RULES], "\n".join(lines))
        self.assertEqual(
            reloaded["docs"][server.PROCESS], self.sample["docs"][server.PROCESS]
        )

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
