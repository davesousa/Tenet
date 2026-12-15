import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import folders
import processes
import review
import server


class StudioTests(unittest.TestCase):
    def setUp(self):
        space = tempfile.TemporaryDirectory()
        self.addCleanup(space.cleanup)
        self.enterContext(patch.object(server, "ROOT", Path(space.name).resolve()))
        self.s = server.api(
            {
                "action": "create",
                "name": "Example",
                "size": "Solo",
                "goal": "Map",
                "audience": "Friends",
            }
        )
        self.request = {
            "index": 1,
            "spec": {
                "name": "QA",
                "intent": "Thorough testing",
                "use": "Release candidate",
                "skip": "Copy edits",
                "handoff": "Send results to engineering",
            },
            "flow": self.s["flow"],
        }

    def call(self, action, **kwargs):
        return server.api(
            dict(action=action, id=self.s["id"], rev=self.s["rev"], **kwargs)
        )

    def publish(self):
        preview = self.call("flowCheck", **self.request)
        self.s = self.call("flow", preview=preview["proposed"], **self.request)

    def test_workflows_and_rollback(self):
        path = Path(self.s["path"]) / server.PROCESS
        original = path.read_bytes()
        first = self.s["rev"]
        prior = self.call("flowCheck", **self.request)
        self.assertEqual(original, path.read_bytes())
        self.request["spec"]["intent"] = "Speed"
        with self.assertRaisesRegex(ValueError, "Review"):
            self.call("flow", preview=prior["proposed"], **self.request)
        self.publish()
        items = self.s["p"]["workflows"]
        self.assertEqual(
            processes.parse(path.read_text(encoding="utf8"), self.s["p"]), items
        )
        self.assertEqual(len(items), 2)
        self.request["flow"][0]["title"] = "Verify build"
        self.publish()
        self.assertEqual(self.s["p"]["workflows"][0], items[0])
        self.assertIn("Verify build", self.s["docs"][server.PROCESS])
        self.request["remove"] = True
        self.publish()
        self.assertEqual(len(self.s["p"]["workflows"]), 1)
        self.call("rollback", version=first)
        self.assertEqual(original, path.read_bytes())

    def test_external_process_edit(self):
        self.publish()
        path = Path(self.s["path"]) / server.PROCESS
        path.write_text(
            self.s["p"]["process"].replace("## QA", "## Design"), encoding="utf8"
        )
        self.s = self.call("load")
        with self.assertRaisesRegex(ValueError, "pending"):
            self.publish()
        self.s = self.call("resolve", file=server.PROCESS, accept=True)
        self.assertEqual(self.s["p"]["workflows"][1]["name"], "Design")

    def test_duplicate_and_conflict(self):
        self.request["spec"]["name"] = "project PROCESS"
        with self.assertRaisesRegex(ValueError, "unique"):
            self.publish()
        self.request["spec"].update(name="Test", use="General project work")
        self.assertEqual(
            self.call("flowCheck", **self.request)["issues"][0]["kind"],
            "Overlapping triggers",
        )

    def test_interview_is_read_only(self):
        def fake(prompt, schema):
            self.assertIn("Thorough testing", prompt)
            self.assertIn("Friends", prompt)
            return json.dumps({"answer": "What evidence?", "flow": self.s["flow"]})

        data = dict(**self.request, question="QA", mode="new", generate=False)
        self.assertEqual(processes.interview(self.s, data, fake)["flow"], [])
        data["generate"] = True
        self.assertEqual(
            processes.interview(self.s, data, fake)["flow"], self.s["flow"]
        )
        self.assertNotIn("workflows", self.call("load")["p"])

    def test_chat_and_attachment(self):
        self.s["observed"]["notes.md"] = "unrelated\n" * 5000 + "Itinerary verification"

        def fake(prompt, schema):
            self.assertIn("Itinerary verification", prompt)
            self.assertIn("Earlier question", prompt)
            self.assertIn("docs/TEAM.md", prompt)
            return json.dumps(
                {
                    "file": "notes.md",
                    "line": 1,
                    "answer": "See notes.",
                    "recommendation": "remove",
                }
            )

        data = {"question": "Itinerary?", "history": [{"question": "Earlier question"}]}
        for file in ("", "notes.md"):
            result = review.chat(self.s, {}, dict(data, file=file), fake)
            self.assertEqual(result["recommendation"], "advice")
        with self.assertRaisesRegex(ValueError, "attachment"):
            review.chat(self.s, {}, dict(data, file="outside"), fake)

    def test_chat_sees_preview_and_protects_lead(self):
        ctx = dict(
            name="Design",
            active=False,
            draft=True,
            mode="align",
            leadId="a",
            team=[
                dict(
                    id="a", parent="", name="Lead", prompt="Custom draft instructions"
                ),
                dict(id="b", parent="a", name="Designer", prompt=""),
            ],
        )
        plan = dict(updates=[dict(id="b", prompt="Design the checkout")], additions=[])

        def answer(prompt, schema):
            self.assertIn("Custom draft instructions", prompt)
            self.assertIn("teamPlan", schema["required"])
            return json.dumps(
                dict(
                    teamPlan=plan,
                    file="",
                    line=0,
                    answer="Proposed",
                    recommendation="advice",
                )
            )

        result = review.chat(
            self.s, {}, dict(question="Write instructions", visibleTeam=ctx), answer
        )
        self.assertEqual(result["teamPlan"]["updates"], {"b": "Design the checkout"})
        self.assertEqual(ctx["team"][1]["prompt"], "")
        for roles in [[], ["a"], ["a", "b"], ["b", "b"], ["unknown"]]:
            with self.assertRaises(ValueError):
                review.team_proposal(
                    ctx,
                    dict(
                        updates=[dict(id=k, prompt="Change") for k in roles],
                        additions=[],
                    ),
                )

    def test_build_team_assigns_safe_ids_and_inherits_models(self):
        ctx = dict(
            mode="build",
            leadId="a",
            team=[
                dict(id="a", parent="", name="Lead"),
                dict(id="b", parent="a", name="Pool", multi=True),
            ],
        )
        plan = dict(
            updates=[],
            additions=[
                dict(id="new", name="UX", parent="a", prompt="Plan"),
                dict(id="child", name="Research", parent="new", prompt="Study"),
            ],
        )
        lead, worker = review.team_proposal(ctx, plan)["additions"]
        self.assertEqual(worker["parent"], lead["id"])
        self.assertEqual(worker["model"], "Inherit")
        for invalid in ["child", "b", "missing"]:
            plan["additions"][0]["parent"] = invalid
            with self.assertRaises(ValueError):
                review.team_proposal(ctx, plan)

    def test_rule_audit_scoped_context_and_invalid_proposals(self):
        path = Path(self.s["path"]) / server.RULES
        original = path.read_bytes()
        self.s["docs"].update(
            {"design.md": "Optional direction", "private.md": "Unselected example"}
        )

        def fake(prompt, schema):
            self.assertIn("Optimize approvals", prompt)
            self.assertIn("Optional direction", prompt)
            self.assertNotIn("Unselected example", prompt)
            self.assertIn("docs/PROCESS.md", prompt)
            suggestion = {
                "rule": 1,
                "scope": "Release",
                "wording": "Ask before sharing.",
                "reason": "Owner control",
                "action": "edit",
            }
            return json.dumps(
                {
                    "summary": "Review",
                    "findings": [
                        suggestion,
                        suggestion,
                        {"rule": 999, "action": "remove"},
                        dict(suggestion, rule=2, wording=""),
                    ],
                }
            )

        result = review.audit_rules(
            self.s, {}, {"include": ["design.md"], "focus": "Optimize approvals"}, fake
        )
        self.assertEqual(
            [x["action"] for x in result["findings"]],
            ["edit", "discuss", "discuss", "discuss"],
        )
        self.assertEqual(set(result["reviewed"]), set(self.s["docs"]) - {"private.md"})
        for finding in result["findings"][1:]:
            self.assertTrue(finding["unavailable"])
            self.assertTrue(finding["fix"].strip())
            self.assertTrue(finding["question"].strip())
        self.assertEqual(result["findings"][0]["before"], self.s["p"]["rules"][0])
        self.assertEqual(path.read_bytes(), original)
        self.assertEqual(result["rev"], self.s["rev"])

    def test_finding_question_reaches_dedicated_conversation(self):
        def audit(prompt, schema):
            self.assertIn(
                "question", schema["properties"]["findings"]["items"]["required"]
            )
            return json.dumps(
                {
                    "summary": "One decision",
                    "findings": [
                        {
                            "title": "Owner for release tests",
                            "fix": "Assign release tests to QA.",
                            "question": "Should QA own release tests or all tests?",
                            "action": "discuss",
                            "rule": 0,
                        }
                    ],
                }
            )

        item = review.audit_rules(self.s, {}, {}, audit)["findings"][0]

        def respond(prompt, schema):
            self.assertIn("Should QA own release tests or all tests?", prompt)
            self.assertIn("Release only", prompt)
            return json.dumps(
                {
                    "file": "",
                    "line": 0,
                    "answer": "Open Process.",
                    "recommendation": "advice",
                }
            )

        result = review.chat(
            self.s, {}, {"finding": item, "question": "Release only"}, respond
        )
        self.assertEqual(result["answer"], "Open Process.")

    def test_rule_audit_optional_focus(self):
        def fake(prompt, schema):
            return json.dumps({"summary": "No issues", "findings": []})

        self.assertEqual(review.audit_rules(self.s, {}, {}, fake)["findings"], [])

    def test_drop_matches_are_bounded_and_ambiguous(self):
        base = server.ROOT
        for folder in [base / "src" / "Road Trip", base / "work" / "Road Trip"]:
            folder.mkdir(parents=True)
            (folder / "README.md").touch()
        roots = [base / "src", base / "work"]
        self.assertEqual(len(folders.matches("Road Trip", ["README.md"], roots)), 2)
        self.assertFalse(folders.matches("Road Trip", ["other.md"], roots))
        self.assertFalse(folders.matches("Road Trip", ["../README.md"], roots))
        self.assertFalse(folders.matches("Road Trip", ["README.md"], [base]))

    def test_picker_cancel_preserves_empty_path(self):
        with patch.object(folders.subprocess, "run") as run:
            run.return_value.returncode = 0
            run.return_value.stdout = b'""'
            self.assertEqual(server.api({"action": "pickFolder"}), {"path": ""})
