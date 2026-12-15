import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import server, stacks


class StackTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.enterContext(patch.object(server, "ROOT", Path(tmp.name).resolve()))
        self.state = server.api(
            dict(
                action="create", name="Sample", size="Lean", goal="Test", audience="Me"
            )
        )

    def op(self, op, action="stack", **kwargs):
        result = server.api(
            dict(
                action=action,
                id=self.state["id"],
                rev=self.state["rev"],
                op=op,
                **kwargs,
            )
        )
        if action == "stack":
            self.state = result
        return result

    def add(self, source):
        return self.op("add", source=source, name=source)["selectedStack"]

    def test_team_review_scopes_writes_to_selected_stack(self):
        key = self.add("solo")
        alternate = self.state["p"]["alternates"][0]["team"]
        alternate[0]["prompt"] = "Keep this alternate private"
        hidden = self.op("edit", "stackPreview", key=key, team=alternate)
        self.assertEqual(hidden, dict(changes={}, warnings=[]))
        team = self.state["p"]["team"]
        team[1]["prompt"] = "Review the checkout"
        request = dict(key="main", team=team)
        preview = self.op("edit", "stackPreview", **request)["changes"]
        self.assertEqual(set(preview), {"docs/TEAM.md"})
        with self.assertRaisesRegex(ValueError, "Review"):
            self.op("edit", preview={}, **request)
        saved = self.op("edit", preview=preview, **request)
        self.assertEqual(saved["history"][0]["changes"], preview)
        self.assertNotEqual(saved["p"]["alternates"][0]["team"], alternate)

    def activate(self, key):
        preview = self.op("activate", "stackPreview", key=key)
        return self.op("activate", key=key, preview=preview["changes"])

    def test_switch_and_edit_hidden_stack(self):
        original = self.state["docs"]
        key = self.add("efficiency")
        team = self.state["p"]["alternates"][0]["team"]
        team[1]["limit"] = 6
        self.op("edit", key=key, team=team)
        self.assertEqual(self.state["docs"], original)
        with self.assertRaisesRegex(ValueError, "Review"):
            self.op("activate", key=key, preview={})
        state = self.activate(key)
        self.assertEqual(
            set(server.diffs(original, state["docs"])),
            {"AGENTS.md", "docs/TEAM.md", "HANDOFF.md"},
        )
        guide = state["docs"]["docs/TEAM.md"]
        for text in (
            "Maximum 6",
            "must build a work queue",
            "deepseek",
            "gpt-6.3-astra",
        ):
            self.assertIn(text, guide)
        state = self.activate(self.add("solo"))
        for name in ("AGENTS.md", "docs/TEAM.md", "HANDOFF.md"):
            self.assertIn("Do not delegate", state["docs"][name])
            self.assertNotIn("Builder", state["docs"][name])
        self.assertEqual(self.activate(key)["p"]["team"][1]["limit"], 6)
        self.assertEqual(self.activate("main")["docs"], original)

    def test_limits_and_leaf_validation(self):
        key = self.add("allout")
        team = self.state["p"]["alternates"][0]["team"]
        self.assertIn(
            "No stack-specific maximum", self.activate(key)["docs"]["docs/TEAM.md"]
        )
        for n in (0, -2, 1.5, True):
            team[4]["limit"] = n
            with self.assertRaises(ValueError):
                self.op("edit", key=key, team=team)
        del team[4]["limit"]
        for i in (0, 1):
            team[i]["multi"] = True
            with self.assertRaisesRegex(ValueError, "without direct"):
                self.op("edit", key=key, team=team)
            del team[i]["multi"]

    def test_library_snapshots(self):
        key = self.add("efficiency")
        lib = self.op("publish", "libraryEdit", key=key, libraryRev=0, name="Reusable")
        item = lib["items"][0]
        self.assertTrue(item["favorite"])
        self.state = server.api(
            dict(
                action="create", name="Another", size="Solo", goal="Test", audience="Me"
            )
        )
        copied = self.op(
            "add", key=item["id"], libraryRev=1, name="Copy", source="library"
        )
        team = copied["p"]["alternates"][0]["team"]
        team[1]["limit"] = 4
        self.op("edit", key=copied["selectedStack"], team=team)
        self.assertEqual(
            server.api(dict(action="library"))["items"][0]["team"][1]["limit"], 2
        )
        self.assertFalse(
            self.op("star", "libraryEdit", key=item["id"], libraryRev=1)["items"][0][
                "favorite"
            ]
        )
        with self.assertRaises(ValueError):
            self.op("remove", "libraryEdit", key=item["id"], libraryRev=1)

    def test_rename_delete_restore(self):
        key = self.add("solo")
        self.op("rename", key=key, name="Focus")
        rev = self.state["rev"]
        self.op("delete", key=key)
        with self.assertRaises(ValueError):
            self.op("delete", key="main")
        params = dict(id=self.state["id"], rev=self.state["rev"], version=rev)
        self.assertTrue(server.api(dict(action="compare", **params))["stackChange"])
        self.assertEqual(
            server.api(dict(action="rollback", **params))["p"]["alternates"][0]["name"],
            "Focus",
        )

    def test_conflict_and_stale_preview(self):
        key = self.add("solo")
        preview = self.op("activate", "stackPreview", key=key)
        path = Path(self.state["path"]) / "AGENTS.md"
        path.write_text("outside change")
        with self.assertRaisesRegex(ValueError, "Files changed"):
            self.op("activate", key=key, preview=preview["changes"])
        self.assertEqual(path.read_text(), "outside change")
        self.state = server.api(dict(action="load", id=self.state["id"]))
        with self.assertRaisesRegex(ValueError, "pending"):
            self.op("activate", "stackPreview", key=key)

    def test_built_in_model(self):
        def call(args, **kwargs):
            self.assertEqual(args[args.index("--model") + 1], "gpt-6.3-astra")
            self.assertEqual(
                args[args.index("--config") + 1], 'model_reasoning_effort="high"'
            )
            Path(args[args.index("-o") + 1]).write_text("ok")
            return server.subprocess.CompletedProcess(args, 0)

        with (
            patch.object(server, "CODEX", "codex"),
            patch.object(server.subprocess, "run", call),
        ):
            self.assertEqual(server.ask("test"), "ok")
            self.assertEqual(server.ask("test", {"type": "object"}), "ok")
