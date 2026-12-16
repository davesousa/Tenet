import storage
import tempfile
import json
import unittest
from pathlib import Path
from unittest.mock import patch
import server, workflow, onboard


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name).resolve()
        self.enterContext(patch.object(server, "ROOT", self.base / "projects"))
        self.src = self.base / "Existing"
        self.src.mkdir()
        (self.src / "AGENTS.md").write_bytes(b"No delegation.\r\n")
        (self.src / "README.md").write_bytes(b"Test app\r\n")
        (self.src / "main.py").write_bytes(b"# keep\n")
        (self.src / "legacy").mkdir()
        (self.src / "legacy/OLD.md").write_bytes(b"Requires mandatory review.")
        self.inv = server.api(dict(action="inspect", path=str(self.src)))
        self.params = dict(
            path=str(self.src),
            name="Imported",
            digest=self.inv["digest"],
            modes={r["file"]: r["mode"] for r in self.inv["docs"]},
        )
        self.p = server.api(dict(action="prepare", **self.params))["p"]
        self.preview = server.api(dict(action="preview", p=self.p))

    def finish(self):
        return server.api(
            dict(action="import", p=self.p, preview=self.preview, **self.params)
        )

    def test_live_link_rechecks_and_switches_all_saves_and_scans(self):
        state = self.finish()
        copy = Path(state["path"])
        args = dict(id=state["id"], rev=state["rev"], path=str(self.src))
        plan = server.api(dict(action="linkPreview", **args))
        self.assertEqual((self.src / "AGENTS.md").read_bytes(), b"No delegation.\r\n")
        (self.src / "README.md").write_bytes(b"Newer live guide")
        (self.src / "AGENTS.md").write_bytes(b"Updated live instructions.\r\n")
        with self.assertRaisesRegex(ValueError, "Live files changed"):
            server.api(dict(action="linkLive", token=plan["token"], **args))
        plan = server.api(dict(action="linkPreview", **args))
        live = server.api(dict(action="linkLive", token=plan["token"], **args))
        self.assertEqual(live["path"], str(self.src))
        self.assertEqual(live["docs"]["README.md"], "Newer live guide")
        self.assertEqual(
            (Path(live["backup"]) / "AGENTS.md").read_bytes(),
            b"Updated live instructions.\r\n",
        )
        self.assertEqual((self.src / "main.py").read_bytes(), b"# keep\n")
        self.assertFalse(live["pending"])
        live["p"]["prd"] = "Updated brief"
        saved = server.api(
            dict(action="save", id=live["id"], rev=live["rev"], p=live["p"])
        )
        self.assertEqual((self.src / server.PRD).read_text(), "Updated brief")
        self.assertNotEqual((copy / server.PRD).read_text(), "Updated brief")
        (self.src / server.PRD).write_text("Outside change")
        self.assertIn(
            server.PRD, server.api(dict(action="load", id=saved["id"]))["pending"]
        )

    def test_link_rolls_back_on_later_write_failure(self):
        state = self.finish()
        args = dict(id=state["id"], rev=state["rev"], path=str(self.src))
        plan = server.api(dict(action="linkPreview", **args))
        real = server.atomic

        def fail(file, text):
            if file.name == "HANDOFF.md":
                raise OSError("disk full")
            real(file, text)

        with patch.object(server, "atomic", fail), self.assertRaises(OSError):
            server.api(dict(action="linkLive", token=plan["token"], **args))
        self.assertEqual((self.src / "AGENTS.md").read_bytes(), b"No delegation.\r\n")
        self.assertEqual(
            server.api(dict(action="load", id=state["id"]))["path"], state["path"]
        )

    def test_activation_aligns_rules_owners_brief_and_reference(self):
        self.p["rules"] = [dict(scope="Team", text="Solo work only.", why="Staffing")]
        self.p["team"][0]["name"] = "Original agent"
        self.p["flow"][0]["owner"] = "Original agent"
        self.p["prd"] = "Solo work only."
        self.preview = server.api(dict(action="preview", p=self.p))
        state = self.finish()
        state = server.api(
            dict(
                action="stack",
                id=state["id"],
                rev=state["rev"],
                op="add",
                name="Studio",
                source="efficiency",
            )
        )
        args = dict(
            id=state["id"], rev=state["rev"], op="activate", key=state["selectedStack"]
        )
        edits = [
            dict(
                field=k,
                before="Solo work only.",
                after="Route through the active team.",
            )
            for k in ("rule/1/text", "brief/prd")
        ]
        edits.append(
            dict(
                field="reference/README.md",
                before="Test app",
                after="Test app team guide",
            )
        )
        plan = server.api(dict(action="stackPreview", edits=edits, **args))
        self.assertTrue(
            {server.PRD, server.PROCESS, server.RULES, "README.md"}
            <= plan["changes"].keys()
        )
        with self.assertRaisesRegex(ValueError, "Review"):
            server.api(dict(action="stack", edits=edits, preview={}, **args))
        saved = server.api(
            dict(action="stack", edits=edits, preview=plan["changes"], **args)
        )
        self.assertEqual(saved["history"][0]["changes"], plan["changes"])
        self.assertEqual(saved["flow"][0]["owner"], saved["p"]["team"][0]["name"])
        self.assertIn("team guide", saved["docs"]["README.md"])
        restored = server.api(
            dict(
                action="rollback",
                id=saved["id"],
                rev=saved["rev"],
                version=state["rev"],
            )
        )
        self.assertEqual(restored["docs"], state["docs"])
        self.assertEqual((self.src / "README.md").read_bytes(), b"Test app\r\n")

    def test_pending_reference_and_new_note_stay_outside_alignment(self):
        state = self.finish()
        folder = Path(state["path"])
        (folder / "README.md").write_text("Pending reference")
        (folder / "note.md").write_text("New pending note")
        state = server.api(dict(action="load", id=state["id"]))
        self.assertEqual(state["alignmentConflicts"], [])
        args = dict(id=state["id"], rev=state["rev"], op="activate", key="main")
        with self.assertRaisesRegex(ValueError, "Unknown team reference"):
            server.api(
                dict(
                    action="stackPreview",
                    edits=[
                        dict(
                            field="reference/README.md",
                            before="Test app",
                            after="Overwrite",
                        )
                    ],
                    **args,
                )
            )
        edits = [
            dict(
                field="workflow/1/step/1/title",
                before=state["flow"][0]["title"],
                after="Aligned",
            )
        ]
        preview = server.api(dict(action="stackPreview", edits=edits, **args))
        saved = server.api(
            dict(action="stack", edits=edits, preview=preview["digest"], **args)
        )
        self.assertEqual(saved["pending"], state["pending"])
        self.assertEqual((folder / "README.md").read_text(), "Pending reference")
        self.assertEqual((folder / "note.md").read_text(), "New pending note")
        self.assertEqual(saved["flow"][0]["title"], "Aligned")

    def restart(self, state, removed=False):
        args = dict(
            path=str(self.src),
            reset=dict(id=state["id"], removed=removed),
            name="Fresh",
            include=["README.md"],
        )
        inventory = server.api(dict(action="inspect", **args))
        args.update(
            digest=inventory["digest"],
            modes={d["file"]: d["mode"] for d in inventory["docs"]},
        )
        args["p"] = server.api(dict(action="prepare", **args))["p"]
        args["preview"] = server.api(dict(action="preview", **args))
        plan = server.api(dict(action="resetPreview", **args))
        return dict(action="resetProject", token=plan["token"], **args)

    def test_reset_reads_current_folder_and_protects_new_changes(self):
        state = self.finish()
        old = Path(state["path"])
        (self.src / "README.md").write_bytes(b"Current brief\r\n")
        (self.src / "new.md").write_text("Keep this")
        request = self.restart(state)
        self.assertEqual(request["p"]["prd"], "Current brief\n")
        self.assertIn("new.md", request["modes"])
        self.assertEqual((self.src / "AGENTS.md").read_bytes(), b"No delegation.\r\n")
        (self.src / "new.md").write_text("Changed after preview")
        with self.assertRaisesRegex(ValueError, "Source changed"):
            server.api(request)
        self.assertEqual(
            server.api(dict(action="load", id=state["id"]))["path"], str(old)
        )
        request = self.restart(state)
        (self.src / "main.py").write_text("# current code")
        fresh = server.api(request)
        self.assertEqual(fresh["path"], str(self.src))
        self.assertEqual(fresh["docs"]["new.md"], "Changed after preview")
        self.assertEqual((self.src / "main.py").read_text(), "# current code")
        self.assertEqual(
            (Path(fresh["backup"]) / "README.md").read_bytes(), b"Current brief\r\n"
        )
        self.assertEqual((old / "README.md").read_text(), "Test app\n")
        self.assertNotIn(state["id"], fresh["projects"])
        self.assertFalse(fresh["pending"])

    def test_remove_last_and_readd_live_with_fresh_identity(self):
        state = self.finish()
        args = dict(id=state["id"], rev=state["rev"], path=str(self.src))
        preview = server.api(dict(action="linkPreview", **args))
        linked = server.api(dict(action="linkLive", token=preview["token"], **args))
        (self.src / "AGENTS.md").write_text("Outside edits")
        server.api(dict(action="removeProject", id=linked["id"], rev=linked["rev"]))
        self.assertTrue(server.api(dict(action="load"))["empty"])
        self.assertEqual((self.src / "AGENTS.md").read_text(), "Outside edits")
        self.assertEqual(
            server.api(dict(action="removedProjects"))[0]["id"], state["id"]
        )
        fresh = server.api(self.restart(linked, True))
        self.assertNotEqual(fresh["id"], linked["id"])
        self.assertEqual(server.api(dict(action="removedProjects")), [])
        self.assertEqual(
            (Path(fresh["backup"]) / "AGENTS.md").read_text(), "Outside edits"
        )

    def test_reset_write_failure_keeps_old_registration_and_originals(self):
        state = self.finish()
        request = self.restart(state)
        real = server.atomic

        def fail(file, text):
            if file.parent.name == ".state":
                raise OSError("disk full")
            real(file, text)

        with patch.object(server, "atomic", fail), self.assertRaises(OSError):
            server.api(request)
        self.assertEqual((self.src / "AGENTS.md").read_bytes(), b"No delegation.\r\n")
        self.assertFalse((self.src / "HANDOFF.md").exists())
        self.assertEqual(
            server.api(dict(action="load", id=state["id"]))["path"], state["path"]
        )

    def test_large_selection_audits_all_parts_and_checks_quotes(self):
        sources = {
            "AGENTS.md": "Current role",
            "guide.md": "before " + ("alpha beta " * 40000) + " after",
        }
        seen = []

        def answer(prompt, schema):
            text = json.loads(prompt.splitlines()[-1])["files"]["guide.md"]
            seen.append(text)
            return json.dumps(
                {
                    "passages": [
                        {"file": "guide.md", "quote": text[:18]},
                        {"file": "guide.md", "quote": "invented"},
                    ]
                }
            )

        evidence = onboard.audit_sources(sources, ["AGENTS.md"], answer)
        self.assertGreater(len(seen), 2)
        self.assertEqual("".join(seen), sources["guide.md"])
        self.assertEqual(evidence["AGENTS.md"], "Current role")
        self.assertNotIn("invented", evidence["guide.md"])
        self.assertIn("before", evidence["guide.md"])

    def test_created_project_reset_can_only_open_own_storage_directory(self):
        state = server.api(
            dict(
                action="create",
                name="Direct",
                goal="Test",
                audience="Everyone",
                size="Solo",
            )
        )
        self.src = Path(state["path"])
        with self.assertRaises(ValueError):
            server.api(
                dict(
                    action="inspect",
                    path=str(server.ROOT / ".state"),
                    reset=dict(id=state["id"]),
                )
            )
        rebuilt = server.api(self.restart(state))
        self.assertEqual(rebuilt["path"], state["path"])
        self.assertEqual(rebuilt["rev"], 1)

    def test_only_markdown_affects_import_and_size(self):
        (self.src / "asset.bin").write_bytes(b"large" * 200000)
        (self.src / "build").mkdir()
        (self.src / "build" / "generated.md").write_text("Ignore build outputs")
        scan = server.api(dict(action="inspect", path=str(self.src)))
        self.assertEqual(scan["digest"], self.inv["digest"])
        self.assertEqual(
            scan["size"],
            sum((self.src / f).stat().st_size for f in self.params["modes"]),
        )
        project = self.finish()
        self.assertTrue(
            all(
                f.suffix == ".md"
                for f in Path(project["path"]).rglob("*")
                if f.is_file()
            )
        )
        with self.assertRaises(ValueError):
            storage.cleanup(
                server.ROOT,
                dict(
                    project=project["id"], source=str(self.src), action="cleanupPreview"
                ),
                lambda _: None,
                server.LOCK,
            )

    def test_legacy_cleanup_verifies_original_and_leaves_documents(self):
        project = self.finish()
        folder = Path(project["path"])
        index = server.ROOT / ".state" / (project["id"] + ".json")
        data = json.loads(index.read_bytes())
        del data["docsOnly"]
        index.write_text(json.dumps(data), encoding="utf8")
        (folder / "main.py").write_bytes(b"# keep\n")
        (folder / "unique.bin").write_bytes(b"unique")
        (folder / "changed.bin").write_bytes(b"abc")
        (self.src / "changed.bin").write_bytes(b"xyz")
        row = server.api(dict(action="storage"))[0]
        self.assertTrue(row["legacy"])
        self.assertEqual(row["other"], 16)

        def run(token=None):
            return storage.cleanup(
                server.ROOT,
                dict(
                    project=project["id"],
                    source=str(self.src),
                    action="cleanupApply" if token else "cleanupPreview",
                    token=token,
                ),
                lambda _: None,
                server.LOCK,
            )

        preview = run()
        self.assertEqual(preview["paths"], ["main.py"])
        (self.src / "main.py").write_bytes(b"altered")
        with self.assertRaisesRegex(ValueError, "changed"):
            run(preview["token"])
        self.assertTrue((folder / "main.py").exists())
        (self.src / "main.py").write_bytes(b"# keep\n")
        self.assertEqual(run(run()["token"])["count"], 1)
        self.assertFalse((folder / "main.py").exists())
        self.assertEqual((self.src / "main.py").read_bytes(), b"# keep\n")
        for f in ("README.md", "unique.bin", "changed.bin", "AGENTS.md"):
            self.assertTrue((folder / f).exists())
        self.assertFalse(server.api(dict(action="load", id=project["id"]))["pending"])

    def test_interrupted_import_visible_and_cleanup_scoped_to_legacy_folder(self):
        folder = server.ROOT / "partial"
        (folder / workflow.ARCHIVE / "originals").mkdir(parents=True)
        (folder / "main.py").write_bytes((self.src / "main.py").read_bytes())
        (server.ROOT / "unrelated").mkdir()
        (server.ROOT / "unrelated" / "main.py").write_bytes(b"# keep\n")
        rows = server.api(dict(action="storage"))
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(row["status"], "Unregistered copy")
        self.assertTrue(row["legacy"])
        request = dict(project=row["id"], source=str(self.src), action="cleanupPreview")
        preview = storage.cleanup(server.ROOT, request, lambda _: None, server.LOCK)
        self.assertEqual(preview["paths"], ["main.py"])
        (folder / ".git").mkdir()
        with self.assertRaises(ValueError):
            storage.cleanup(
                server.ROOT,
                dict(request, action="cleanupApply", token=preview["token"]),
                lambda _: None,
                server.LOCK,
            )
        self.assertTrue((folder / "main.py").exists())

    def test_discard_only_confirmed_unchanged_orphan(self):
        folder = server.ROOT / "partial"
        (folder / workflow.ARCHIVE / "originals").mkdir(parents=True)
        item = folder / ".hidden"
        item.write_bytes(b"old")
        row = server.api(dict(action="storage"))[0]
        self.assertTrue(row["orphan"])
        preview = dict(action="discardPreview", project=row["id"])
        result = server.api(preview)
        apply = dict(preview, action="discardApply", token=result["token"])
        with self.assertRaises(ValueError):
            server.api(apply)
        apply["confirm"] = folder.name
        item.write_bytes(b"changed")
        with self.assertRaises(ValueError):
            server.api(apply)
        self.assertTrue(item.exists())
        apply["token"] = server.api(preview)["token"]
        self.assertEqual(server.api(apply), dict(size=7, count=1))
        self.assertFalse(folder.exists())
        self.assertTrue((self.src / "main.py").exists())

    def test_discard_rejects_git_and_new_registration(self):
        folder = server.ROOT / "partial"
        (folder / workflow.ARCHIVE / "originals").mkdir(parents=True)
        row = server.api(dict(action="storage"))[0]
        preview = dict(action="discardPreview", project=row["id"])
        token = server.api(preview)["token"]
        (folder / ".git").mkdir()
        with self.assertRaisesRegex(ValueError, "Git"):
            server.api(preview)
        (folder / ".git").rmdir()
        index = server.ROOT / ".state" / "existing.json"
        index.parent.mkdir(exist_ok=True)
        index.write_text('{"id":"existing","folder":"partial"}')
        with self.assertRaisesRegex(ValueError, "unregistered"):
            server.api(
                dict(preview, action="discardApply", token=token, confirm="partial")
            )
        self.assertTrue(folder.exists())

    def test_import_keeps_people_and_optional_helpers_out_of_team(self):
        source = (
            "Owner | Sam decides goals.\nAgent handles work.\nUse a Scout when helpful."
        )
        roles = [
            dict(name=name, parent=parent, prompt="Work")
            for name, parent in [("Sam", ""), ("Agent", "Sam"), ("Scout", "Agent")]
        ]
        result = dict(team=roles, humanOwners=["Sam"], standingTeam=True, findings=[])
        original = onboard.source_outline(
            {"AGENTS.md": source},
            dict(
                team=[
                    dict(**a, file="AGENTS.md", quote=line)
                    for a, line in zip(roles, source.splitlines())
                ]
            ),
        )
        self.p["flow"][0]["owner"] = "Sam"
        self.p["flow"][1]["owner"] = "Scout"
        onboard.import_team(self.p, result, original, ["AGENTS.md"], False)
        self.assertEqual([a["name"] for a in self.p["team"]], ["Agent"])
        self.assertEqual(self.p["flow"][0]["owner"], "Sam")
        self.assertEqual(self.p["flow"][1]["owner"], "Agent")
        self.assertIn("Solo mode", server.render(self.p)["docs/TEAM.md"])

    def test_standing_roster_requires_current_evidence_and_respects_solo(self):
        roles = [
            dict(name="Lead", parent="", prompt="Own delivery"),
            dict(name="Builder", parent="Lead", prompt="Build"),
        ]
        path = "docs/TEAM.md"
        source = "## Lead\nReports to project owner\n## Builder\nReports to Lead"
        original = onboard.source_outline({path: source})
        for standing, active, solo, expected in [
            (True, [path], False, 2),
            (False, [path], False, 1),
            (True, [], False, 1),
            (True, [path], True, 1),
        ]:
            result = dict(team=roles, standingTeam=standing, findings=[])
            onboard.import_team(self.p, result, original, active, solo)
            self.assertEqual(len(self.p["team"]), expected)

    def test_original_outline_uses_source_not_draft(self):
        original = server.render(self.p)
        original["docs/PROCESS.md"] = workflow.process_text(self.p["flow"])
        original["docs/RULES.md"] = "# Rules\n\n- [Launch] Review once. — Owner request"
        result = onboard.source_outline(original)
        self.assertEqual(
            result["flow"]["nodes"][0]["routes"], self.p["flow"][0]["routes"]
        )
        self.assertEqual(result["team"]["nodes"][0]["name"], self.p["team"][0]["name"])
        self.assertEqual(
            result["rules"]["nodes"][0]["quote"],
            "- [Launch] Review once. — Owner request",
        )
        for section in result.values():
            for n in section["nodes"]:
                self.assertIn(n["quote"], original[n["file"]])

    def test_unverified_source_edges_and_quotes_are_rejected(self):
        files = {"AGENTS.md": "Confirm and ship."}
        n = dict(
            file="AGENTS.md",
            quote="Confirm and ship.",
            title="Ship",
            owner="",
            routes=[],
        )
        for invalid in (
            dict(n, file="elsewhere.md"),
            dict(n, quote="Deploy"),
            dict(n, routes=[{"to": 3, "when": "ok"}]),
        ):
            self.assertNotIn("flow", onboard.source_outline(files, {"flow": [invalid]}))
        result = onboard.source_outline(files, {"flow": [n]})
        self.assertEqual(result["flow"]["method"], "AI reconstruction")

    def test_original_view_revalidates_source_and_respects_selection(self):
        def model(prompt, schema):
            self.assertIn("No delegation.", prompt)
            self.assertNotIn("Test app", prompt)
            self.assertNotIn("Requires mandatory review", prompt)
            return '{"rules":[{"file":"AGENTS.md","quote":"No delegation."}]}'

        result = onboard.original_view(self.params, server.ROOT, model)
        self.assertEqual(result["rules"]["nodes"][0]["quote"], "No delegation.")
        (self.src / "README.md").write_text("changed")
        with self.assertRaisesRegex(ValueError, "Source changed"):
            server.api(dict(action="originalView", **self.params))

    def test_import_preserves_bytes_and_excludes_archived_instructions(self):
        result = self.finish()
        folder = Path(result["path"])
        self.assertEqual(result["pending"], {})
        self.assertNotIn("legacy/OLD.md", result["docs"])
        self.assertFalse((folder / "main.py").exists())
        for f in self.params["modes"]:
            self.assertEqual(
                (folder / workflow.ARCHIVE / "originals" / f).read_bytes(),
                (self.src / f).read_bytes(),
            )
        self.assertEqual((self.src / "AGENTS.md").read_bytes(), b"No delegation.\r\n")
        self.assertEqual(result["docs"]["README.md"], "Test app\n")
        self.assertTrue(
            any(i["kind"] == "Possible conflict" for i in self.inv["issues"])
        )

    def test_import_checks_source_and_preview(self):
        self.preview["AGENTS.md"] = "old"
        with self.assertRaisesRegex(ValueError, "Review"):
            self.finish()
        (self.src / "README.md").write_bytes(b"updated")
        with self.assertRaisesRegex(ValueError, "Source changed"):
            self.finish()
        self.assertFalse(server.ROOT.exists())

    def test_versions_and_impact(self):
        result = self.finish()
        flow = result["flow"]
        flow[1]["owner"] = "Missing owner"
        flow[1]["detail"] = "Always use legacy/OLD.md"
        base = dict(id=result["id"], rev=result["rev"], flow=flow)
        r = server.api(dict(action="flowCheck", **base))
        self.assertEqual(
            {f["kind"] for f in r["issues"]},
            {"Archived source", "Scope check", "Unassigned role"},
        )
        with self.assertRaises(ValueError):
            server.api(dict(action="flow", preview="different", **base))
        saved = server.api(dict(action="flow", preview=r["proposed"], **base))
        params = dict(id=result["id"], rev=saved["rev"], version=1)
        diff = server.api(dict(action="compare", **params))
        self.assertIn(server.PROCESS, diff["changes"])
        old = server.api(dict(action="rollback", **params))
        self.assertEqual(old["docs"], result["docs"])
        self.assertEqual(old["versions"], [3, 2, 1])
        self.assertFalse((Path(old["path"]) / "main.py").exists())

    def test_invalid_connection(self):
        self.p["flow"][0]["routes"][0]["to"] = 999
        with self.assertRaises(ValueError):
            workflow.process_text(self.p["flow"])

    def test_selected_sources_only(self):
        with patch.object(workflow, "audit", side_effect=ValueError("mock")) as audit:
            with self.assertRaisesRegex(ValueError, "mock"):
                server.api(dict(action="prepare", ai=True, **self.params))
            self.assertEqual(set(audit.call_args.args[1]["active"]), {"AGENTS.md"})

    def guide(self, **fields):
        import json
        import onboard

        response = dict(
            answer="Explanation",
            terms=["Test app"],
            references=[],
            flow=None,
            team=None,
            rules=None,
            prd=None,
        )
        response.update(fields)
        with patch.object(server, "ask", return_value=json.dumps(response)) as ask:
            result = onboard.guide(
                dict(
                    **self.params,
                    p=self.p,
                    question="What does this mean?",
                    focus="Step 1",
                    history=[{"question": "Earlier question"}],
                ),
                server.ROOT,
                server.ask,
                server.render,
                server.diffs,
            )
            prompt = ask.call_args.args[0]
            self.assertIn("Earlier question", prompt)
            self.assertNotIn("Requires mandatory review.", prompt)
            if not self.params.get("include"):
                self.assertNotIn("Test app", prompt)
            return result

    def test_explanation_and_local_search(self):
        result = self.guide()
        self.assertFalse(result["changes"])
        self.assertEqual(
            result["matches"], [dict(file="README.md", lines=[1], excluded=True)]
        )
        self.assertFalse(server.ROOT.exists())

    def test_reference_changes_are_scoped_and_previewed(self):
        change = dict(file="README.md", before="Test app", after="New text")
        with self.assertRaisesRegex(ValueError, "exactly"):
            self.guide(references=[change])
        self.params["include"] = ["README.md"]
        with self.assertRaisesRegex(ValueError, "exactly"):
            self.guide(references=[dict(change, before="wrong")])
        result = self.guide(references=[change], prd="# New brief")
        self.assertEqual(set(result["changes"]), {"README.md", "docs/PRD.md"})
        self.p = result["p"]
        self.params["edits"] = result["edits"]
        with self.assertRaisesRegex(ValueError, "Review"):
            self.finish()
        self.preview = server.api(dict(action="preview", p=self.p, **self.params))
        state = self.finish()
        root = Path(state["path"])
        self.assertEqual((root / "README.md").read_bytes(), b"New text\n")
        self.assertEqual(
            (root / workflow.ARCHIVE / "originals/README.md").read_bytes(),
            b"Test app\r\n",
        )
        self.assertEqual((self.src / "README.md").read_bytes(), b"Test app\r\n")
        self.assertEqual(state["pending"], {})

    def test_no_unselected_or_arbitrary_writes(self):
        for file in ("../other.md", "AGENTS.md", "legacy/OLD.md", "README.md"):
            self.params["edits"] = {file: "overwritten"}
            with self.assertRaisesRegex(ValueError, "selected"):
                self.finish()
        self.assertFalse(server.ROOT.exists())
