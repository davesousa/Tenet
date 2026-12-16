import hashlib
import alignment
import storage
import folders
import processes
import import_jobs
import stacks
import workflow, onboard
from catalog import catalog
import review
import datetime
import difflib
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import uuid
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# Continue opening pre-rename workspaces in place.
legacy_home = Path.home() / "AgentSwarm"
default_home = (
    legacy_home if (legacy_home / ".state").is_dir() else Path.home() / "TenetProjects"
)
ROOT = Path(
    os.getenv("TENET_HOME") or os.getenv("SWARM_HOME") or default_home
).resolve()
WEB = Path(__file__).parent / "web"
LOCK = threading.Lock()
CODEX = shutil.which("codex")
PORT = int(os.getenv("TENET_PORT") or os.getenv("SWARM_PORT", "4317"))
RULES = "docs/RULES.md"
PRD = "docs/PRD.md"
PROCESS = "docs/PROCESS.md"


def check(ok, msg="Invalid project data"):
    if not ok:
        raise ValueError(msg)


def atomic(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w", dir=path.parent, delete=False, encoding="utf8", newline="\n"
    ) as f:
        f.write(text)
    if os.name == "posix" and path.is_file():
        os.chmod(f.name, path.stat().st_mode & 0o777)
    os.replace(f.name, path)


def starter(name, goal, audience, size):
    roles = [
        (
            "Orchestrator",
            "",
            "Route each task to the closest owner. Resolve overlaps and verify the final result.",
            0,
        ),
        (
            "Design Lead",
            "0",
            "Own flows and visual decisions. Delegate interface details to the UI Designer.",
            1,
        ),
        (
            "Engineering Lead",
            "0",
            "Own architecture and integration. Delegate implementation to the Developer.",
            2,
        ),
        (
            "Strategy Lead",
            "0",
            "Set priorities against the PRD. Assign evidence gathering to the Researcher.",
            3,
        ),
        (
            "UI Designer",
            "1",
            "Deliver interface states, interactions and accessibility notes.",
            4,
        ),
        (
            "Developer",
            "2",
            "Implement the agreed change and report passing and failing tests.",
            5,
        ),
        (
            "Researcher",
            "3",
            "Test assumptions against sources and label uncertainties.",
            6,
        ),
    ]
    if size != "Studio":
        roles = [
            (
                "Orchestrator",
                "",
                "Plan the smallest useful change and verify the result.",
                0,
            )
        ]
        if size == "Lean":
            roles += [
                ("Builder", "0", "Implement a complete slice and test it.", 2),
                (
                    "Reviewer",
                    "0",
                    "Check the change against the brief and report gaps.",
                    3,
                ),
            ]
    team = []
    for i, (role, parent, prompt, color) in enumerate(roles):
        harness, model = "Inherit", "Inherit"
        if size == "Studio" and i:
            harness, model = {
                1: ("Claude Code", "claude-sonnet-5-5"),
                2: ("Codex CLI", "gpt-6.3-astra"),
                3: ("Antigravity", "gemini-4-neon"),
            }.get(i, (harness, model))
        team.append(
            {
                "id": str(i),
                "name": role,
                "parent": parent,
                "prompt": prompt,
                "color": color,
                "harness": harness,
                "model": model,
                "thinking": "Inherit" if harness == "Inherit" else "Default",
            }
        )
    return {
        "name": name,
        "team": team,
        "focusedHandoff": True,
        "rules": [
            {
                "scope": "Project",
                "text": "Ask before publishing changes outside this workspace.",
                "why": "Keep releases under owner control.",
            },
            {
                "scope": "Project",
                "text": "Report what was tested and any remaining uncertainty at handoff.",
                "why": "Make the result independently checkable.",
            },
        ],
        "prd": f"# {name}\n\n## Goal\n{goal}\n\n## Audience\n{audience}\n\n## First milestone\nDemonstrate one complete user journey and record what still needs validation.",
        "process": "# Process\n\n1. Read the brief and identify a testable outcome.\n2. Choose the smallest change and assign an owner from the team.\n3. Implement and verify the outcome.\n4. Hand back evidence, open questions and the next action.",
    }


def validate(p):
    def line(s):
        check(
            isinstance(s, str)
            and s.strip()
            and "\n" not in s
            and "\r" not in s
            and len(s) < 250
        )

    line(p["name"])
    check(isinstance(p.get("focusedHandoff", False), bool))
    stacks.validate_slots(p["team"])
    ids = {a["id"]: a for a in p["team"]}
    check(
        len(ids) == len(p["team"]) and sum(not a["parent"] for a in p["team"]) == 1,
        "Keep exactly one root agent.",
    )
    check(
        len({a["name"].casefold() for a in p["team"]}) == len(ids),
        "Agent names must be unique.",
    )
    for a in p["team"]:
        for k in ("id", "name", "harness", "model"):
            line(a[k])
        line(a.get("thinking", "Default"))
        if a["harness"] == "Inherit":
            check(
                a["model"] == "Inherit" and a.get("thinking") == "Inherit",
                "Inherited agents use all parent settings.",
            )
        check(a["prompt"].strip() and a["color"] in range(7))
        seen = set()
        while a["parent"]:
            check(
                a["parent"] in ids and a["parent"] not in seen,
                "Reporting lines must lead to the root.",
            )
            seen.add(a["parent"])
            a = ids[a["parent"]]
    for index, rule in enumerate(p["rules"], 1):
        error = review.rule_error(rule)
        check(not error, f"Rule {index}. {error}")
    check(p["prd"].strip() and p["process"].strip())


DEFAULT_STARTUP = "Read AGENTS.md and its linked files. Summarize the goal, name the owner of the first milestone and propose one verifiable first step."
FOCUSED_STARTUP = (
    "Classify the request first. Read AGENTS.md and the required core documents. "
    "Consult only specialist references relevant to the request. "
    "Only for project onboarding or explicit planning, summarize the goal, name the "
    "first milestone owner and propose one verifiable first step. "
    "Otherwise address the request directly."
)


def render(p):
    startup = FOCUSED_STARTUP if p.get("focusedHandoff") else DEFAULT_STARTUP
    validate(p)
    names = {a["id"]: a["name"] for a in p["team"]}
    root = next(a for a in p["team"] if not a["parent"])
    team = [
        "# Team",
        stacks.policy(p),
        "The active chat controls its own harness, model and thinking level. Never switch or restart it to match a preference. Explicit worker preferences apply only when delegating.",
    ]
    for a in p["team"]:
        children = ", ".join(x["name"] for x in p["team"] if x["parent"] == a["id"])
        setup = (
            (
                "Inherit the parent chat's actual harness, model and thinking level."
                if a["parent"]
                else "Inherit the active chat's harness, model and thinking level."
            )
            if a["harness"] == "Inherit"
            else f"{a['harness']} / {a['model']} / thinking: {a.get('thinking', 'Default')}"
        )
        team.append(
            f"## {a['name']}\nReports to {names.get(a['parent'], 'project owner')}  \nDirect reports: {children or 'None'}  \nPreferred setup: {setup}{stacks.slot_text(a, names.get(a['parent']))}\n\n{a['prompt']}"
        )
    rules = ["# Approved rules"] + [
        f"- [{r['scope']}] {r['text']} — {r['why']}" for r in p["rules"]
    ]
    references = ""
    if "references" in p:
        references = (
            "\nArchived originals under .agentswarm-archive are historical only.\n"
        )
        if p["references"]:
            references += "\n## Specialist references\n" + "".join(
                f"- {ref}\n" for ref in p["references"]
            )
    routing = (
        "Report proposed durable changes with their scope and source. Use Tenet for managed edits."
        if "references" in p
        else "Propose durable changes with scope,\nreason and source to the owner in your handoff. Manage these files through Tenet."
    )
    rule_doc = "\n\n".join(rules) + "\n"
    check(
        len(rule_doc.encode()) <= 1000000,
        "Shorten the rules document to fit within 1 MB.",
    )
    return {
        "AGENTS.md": f"""# {p["name"]}

{stacks.policy(p)}

Start with [the brief](docs/PRD.md). Read [approved rules](docs/RULES.md)
for project and applicable scoped requirements before work. Use [the team](docs/TEAM.md)
for ownership, prompts and preferred tools and [the process](docs/PROCESS.md) for sequencing.
Report unavailable capabilities. A role assignment does not grant permission to delegate.

Keep task-specific requests local to the task. {routing}
{references}""",
        RULES: rule_doc,
        "docs/TEAM.md": "\n\n".join(team) + "\n",
        PRD: p["prd"],
        PROCESS: p["process"],
        "HANDOFF.md": f"Act as {root['name']} for {p['name']}. {stacks.policy(p)} Keep the active chat’s harness, model and thinking level regardless of any launch preference. {startup} Flag missing permissions or unavailable tools before relying on them.\n",
    }


def checkpoint(s, extra=()):
    dest = ROOT / ".versions" / s["id"] / f"{s['rev']}.json"
    if not dest.exists() or extra:
        managed = {
            f: s["docs"][f]
            for f in set(render(s["p"]))
            | set(extra)
            | (set(s["p"].get("references", [])) & set(s["docs"]))
        }
        atomic(
            dest,
            json.dumps(
                dict(
                    p=s["p"],
                    docs=managed,
                    title=s["history"][0]["title"],
                    time=s["history"][0]["time"],
                ),
                ensure_ascii=False,
            ),
        )


def versions(s):
    path = ROOT / ".versions" / s["id"]
    return sorted([int(f.stem) for f in path.glob("*.json")], reverse=True)


def restore_version(s, b):
    v = int(b["version"])
    check(v in versions(s), "Unknown version.")
    data = json.loads((ROOT / ".versions" / s["id"] / f"{v}.json").read_bytes())
    check(
        set(data["docs"]) <= set(s["docs"]),
        "A versioned reference is missing. Restore it before comparing.",
    )
    changes = diffs({f: s["docs"][f] for f in data["docs"]}, data["docs"])
    if b["action"] == "compare":
        return dict(
            changes=changes,
            time=data["time"],
            title=data["title"],
            stackChange=stacks.available(s["p"]) != stacks.available(data["p"]),
            stackNames=[a["name"] for a in stacks.available(data["p"])],
        )
    check(
        not diffs(s["docs"], s["observed"]), "Resolve pending edits before restoring."
    )
    validate(data["p"])

    def commit():
        s["p"] = data["p"]
        s["docs"].update(data["docs"])
        s["observed"].update(data["docs"])
        record(s, f"Restored version {v}", changes)

    save_files(s, changes, data["docs"], commit)


def record(s, title, changes):
    s["rev"] += 1
    s["history"].insert(
        0,
        {
            "time": datetime.datetime.now().astimezone().isoformat(),
            "title": title,
            "changes": changes,
        },
    )
    checkpoint(s)
    atomic(ROOT / ".state" / (s["id"] + ".json"), json.dumps(s, ensure_ascii=False))


def folder_path(s):
    return Path(s["live"]) if s.get("live") else ROOT / s["folder"]


def folder(s):
    path = folder_path(s)
    check(
        path.resolve() == path and path.is_dir(),
        "Project directory moved or unavailable.",
    )
    return path


def write_set(path, updates, expected, commit):
    """Restore original bytes if a subsequent file or state write fails."""
    written = {}
    try:
        for name, body in updates.items():
            target = path / name
            check(
                target.is_relative_to(path)
                and target.resolve() == target
                and not target.is_symlink(),
                f"Unsupported path: {name}",
            )
            old = target.read_bytes() if target.exists() else None
            check(old == expected[name], f"{name} changed. Review again.")
            atomic(target, body)
            written[target] = old
        commit()
    except Exception:
        for target, old in reversed(written.items()):
            if old is None:
                target.unlink()
            else:
                with tempfile.NamedTemporaryFile(
                    dir=target.parent, delete=False
                ) as tmp:
                    tmp.write(old)
                if os.name == "posix":
                    os.chmod(tmp.name, target.stat().st_mode & 0o777)
                os.replace(tmp.name, target)
        raise


def link_live(s, b, states):
    check("archive" in s and not s.get("live"), "Choose an unlinked imported project.")
    check(s["docs"] == s["observed"], "Resolve pending edits in Review first.")
    path, _, disk, *_ = workflow.inventory(b["path"], ROOT)
    check(str(path) == b["path"], "Use the exact resolved project path: " + str(path))
    for state in states:
        live = json.loads(state.read_bytes()).get("live")
        if live:
            other = Path(live)
            check(
                other != path
                and other not in path.parents
                and path not in other.parents,
                "Another Tenet project already manages this folder tree.",
            )
    before = {f: disk[f] for f in s["docs"] if f in disk}
    # Keep newer live references if the working copy still contains the imported original.
    retained = []
    for name, body in before.items():
        if s["archive"].get(name) != "reference" or s["docs"][name] == body:
            continue
        original = folder(s) / workflow.ARCHIVE / "originals" / name
        if (
            original.resolve() == original
            and original.is_file()
            and original.read_text(encoding="utf-8-sig") == s["docs"][name]
        ):
            retained.append(name)
            s["docs"][name] = s["observed"][name] = body
    changes = diffs(before, s["docs"])
    raw = {}
    for name in s["docs"]:
        target = path / name
        check(
            target.resolve() == target
            and not target.is_symlink()
            and (not target.exists() or name in disk),
            f"Cannot link {name}. Check spelling, exclusions and links.",
        )
        raw[name] = target.read_bytes() if name in disk else None
        if raw[name] is not None:
            check(
                raw[name].decode("utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
                == before[name],
                "Folder changed. Preview again.",
            )
    token = hashlib.sha256(
        json.dumps(
            [
                str(path),
                s["id"],
                s["rev"],
                changes,
                {
                    f: hashlib.sha256(v).hexdigest() if v is not None else None
                    for f, v in raw.items()
                },
            ],
            sort_keys=True,
        ).encode()
    ).hexdigest()
    if b["action"] == "linkPreview":
        return dict(
            changes=changes,
            token=token,
            retained=retained,
            untouched=sorted(set(disk) - set(s["docs"])),
        )
    check(b.get("token") == token, "Live files changed. Preview again.")
    backup = ROOT / ".live-backups" / s["id"] / uuid.uuid4().hex
    for name in changes:
        if raw[name] is not None:
            dest = backup / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(raw[name])
    s["live"] = str(path)
    s["backup"] = str(backup) if backup.exists() else ""
    s["unmanaged"] = sorted(set(disk) - set(s["docs"]))
    write_set(
        path,
        {f: s["docs"][f] for f in changes},
        raw,
        lambda: record(s, "Linked live project folder", changes),
    )


def retire(index, bucket=".removed"):
    dest = ROOT / bucket / index.name
    dest.parent.mkdir(exist_ok=True)
    check(not dest.exists(), "Project already removed.")
    index.rename(dest)
    return dest


def onboard_live(b, states, docs):
    reset = b.get("reset")
    index, old = (
        workflow.reset_record(ROOT, reset)
        if reset
        else (None, {"rev": 0, "folder": ""})
    )
    src, _, originals, *_ = workflow.sources(b, ROOT)
    check(str(src) == b["path"], "Use the exact resolved folder path: " + str(src))
    for state in states:
        if state == index:
            continue
        other = folder_path(json.loads(state.read_bytes()))
        check(
            other != src and other not in src.parents and src not in other.parents,
            "Another active project manages this folder. Reset that project instead.",
        )
    # Always rebuild from disk, never merge stale copy text into the new project.
    before = {f: originals[f] for f in docs if f in originals}
    changes = diffs(before, docs)
    token = hashlib.sha256(
        json.dumps(
            [reset, old["rev"], str(src), b["digest"], b["modes"], b["p"], docs],
            sort_keys=True,
        ).encode()
    ).hexdigest()
    untouched = sorted(set(originals) - set(docs))
    if b["action"] == "resetPreview":
        return dict(changes=changes, token=token, untouched=untouched)
    check(b.get("token") == token, "The project changed. Review the reset again.")
    key = uuid.uuid4().hex
    backup = ROOT / ".live-backups" / key / "originals"
    expected = {}
    for name in originals.keys() | docs.keys():
        target = src / name
        check(
            target.resolve() == target
            and not target.is_symlink()
            and (not target.exists() or name in originals),
            f"Cannot write through a link or excluded path: {name}",
        )
        raw = target.read_bytes() if name in originals else None
        expected[name] = raw
        if raw is not None:
            check(
                raw.decode("utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
                == originals[name],
                "Source changed. Rescan before continuing.",
            )
            dest = backup / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(raw)
    # Reject changes made while the original files were being backed up.
    workflow.sources(b, ROOT)
    docs.update({f: originals[f] for f in b["p"]["references"] if f not in docs})
    s = dict(
        id=key,
        folder=old["folder"],
        docsOnly=True,
        live=str(src),
        source=str(src),
        backup=str(backup),
        archive=b["modes"],
        unmanaged=sorted(set(originals) - set(docs)),
        p=b["p"],
        rev=0,
        history=[],
        docs=docs,
        observed=docs.copy(),
        sample=False,
    )

    def commit():
        archived = retire(index, ".retired") if index else None
        try:
            record(
                s,
                "Restarted onboarding from disk"
                if reset
                else "Imported live documents",
                changes,
            )
        except Exception:
            if archived:
                archived.rename(index)
            raise

    write_set(src, {f: docs[f] for f in changes}, expected, commit)
    return s


def create(p, imported=None):
    docs = render(p)
    key = uuid.uuid4().hex
    slug = re.sub("[^a-zA-Z0-9_-]+", "-", p["name"]).strip("-")[:60] or "project"
    path = ROOT / slug
    if path.exists() or path.is_reserved():
        path = ROOT / (slug + "-" + key[:6])
    path.mkdir(parents=True)
    if imported:
        source, files, originals, modes, edits = imported
        workflow.copy_documents(source, originals, modes, path)
        docs.update(edits)
    for sub in () if imported else ("src", "assets", "docs/notes"):
        (path / sub).mkdir(parents=True)
    for file, body in docs.items():
        atomic(path / file, body)
    if imported:
        docs.update(
            {
                f: body
                for f, body in originals.items()
                if modes[f] == "reference" and f not in edits
            }
        )
    s = {
        "id": key,
        "folder": path.name,
        "p": p,
        "rev": 0,
        "history": [],
        "docs": docs,
        "observed": docs.copy(),
        "sample": False,
    }
    if imported:
        s["docsOnly"] = True
        s["archive"] = modes
        s["source"] = str(source)
    record(s, "Imported working copy" if imported else "Created project", list(docs))
    return s


def scan(s):
    path = folder(s)
    files = set(s["docs"]) | set(s["observed"])
    for base, dirs, names in os.walk(path):
        dirs[:] = [
            d
            for d in dirs
            if d not in workflow.EXCLUDE
            and d not in ("dist", "build")
            and (Path(base) / d).resolve() == Path(base) / d
        ]
        files.update(
            (Path(base) / n).relative_to(path).as_posix()
            for n in names
            if n.lower().endswith((".md", ".mdx", ".markdown"))
        )
    now = {}
    for name in sorted(files - set(s.get("unmanaged", []))):
        file = path / name
        check(file.resolve() == file, "Linked paths are unsupported.")
        if file.is_file():
            check(
                file.stat().st_size <= 1000000,
                f"{name} exceeds the 1 MB prototype limit.",
            )
            now[name] = file.read_text(encoding="utf-8-sig")
    changes = diffs(s["observed"], now)
    if changes:
        s["observed"] = now
        record(s, "External edit observed", changes)
    return diffs(s["docs"], now)


def diffs(before, after):
    return {
        f: "".join(
            line if line.endswith("\n") else line + "\n\\ No newline at end of file\n"
            for line in difflib.unified_diff(
                before.get(f, "").splitlines(True),
                after.get(f, "").splitlines(True),
                "Approved",
                "Current",
                lineterm="\n",
            )
        )
        for f in sorted(set(before) | set(after))
        if before.get(f) != after.get(f)
    }


def project_updates(s, p):
    before = render(s["p"])
    if p.get("focusedHandoff", False) != s["p"].get("focusedHandoff", False):
        check(
            before["HANDOFF.md"] == s["docs"]["HANDOFF.md"],
            "This project uses a different handoff. Review its instructions before replacing them.",
        )
    if s["p"]["team"] != p["team"] or s["p"].get("stack") != p.get("stack"):
        for name in ("docs/TEAM.md", "HANDOFF.md", "AGENTS.md"):
            before[name] = s["docs"][name]
    updates = {f: text for f, text in render(p).items() if before.get(f) != text}
    check(
        not set(updates).intersection(diffs(s["docs"], s["observed"])),
        "Review external edits to this document before saving.",
    )
    return updates


def save(s, p, title="Updated in Tenet", refs=None):
    updates = {**project_updates(s, p), **(refs or {})}
    if refs:
        checkpoint(s, refs)
    docs = {**s["docs"], **updates}
    changes = diffs(s["docs"], docs)

    def commit():
        s.update(p=p, docs=docs, observed={**s["observed"], **updates})
        record(s, title, changes)

    save_files(s, changes, docs, commit)


def save_files(s, changes, docs, commit):
    path = folder(s)
    expected = {f: (path / f).read_bytes() for f in changes}
    for f, raw in expected.items():
        check(
            raw.decode("utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
            == s["observed"][f],
            f"{f} changed. Refresh and review.",
        )

    write_set(path, {f: docs[f] for f in changes}, expected, commit)


def resolve(s, f, accept, revision=None, *, from_chat=False):
    current = s["observed"].get(f)
    original = s["docs"].get(f)
    disk_before = current
    if revision is not None:
        check(accept and f in review.EDITABLE)
        current = revision
    if accept:
        if f in (PRD, PROCESS, RULES):
            check(current and current.strip(), "Required documents cannot be empty.")
            p = s["p"]
            if f == RULES:
                check(
                    len(current.encode()) <= 1000000,
                    "Shorten the rules document to fit within 1 MB.",
                )
                lines = [x for x in current.splitlines() if x.strip()]
                check(lines.pop(0) == "# Approved rules", "Keep the original heading.")
                p["rules"] = []
                for line in lines:
                    m = re.fullmatch(r"- \[([^\]]+)\] (.+?) — (.+)", line)
                    check(
                        m,
                        f"Rule {len(p['rules']) + 1}. Use - [Scope] Rule — Reason on a single line.",
                    )
                    p["rules"].append(dict(zip(("scope", "text", "why"), m.groups())))
            else:
                p["prd" if f == PRD else "process"] = current
            if f == PROCESS and p.get("workflows"):
                p["workflows"] = processes.parse(current, p)
                p["flow"] = p["workflows"][0]["flow"]
            validate(p)
            if revision is not None:
                atomic(folder(s) / f, current)
                s["observed"][f] = current
        else:
            check(
                f not in render(s["p"]),
                "Restore generated documents and edit their source in the app.",
            )
        if current is None:
            del s["docs"][f]
        else:
            s["docs"][f] = current
    else:
        check(
            original is not None,
            "New files can be tracked or moved outside the project.",
        )
        atomic(folder(s) / f, original)
        s["observed"][f] = original
    source, target = (original, current) if accept else (current, original)
    if revision is not None and current != disk_before:
        source = disk_before
    record(
        s,
        (
            "Approved via Ask AI · "
            if from_chat
            else "Revised and accepted "
            if revision is not None
            else "Accepted "
            if accept
            else "Restored "
        )
        + f,
        {f: diffs({f: source or ""}, {f: target or ""}).get(f, "")},
    )


def codex_timeout(schema):
    fields = (schema or {}).get("properties", {})
    return (
        900
        if "flow" in fields
        or "findings" in fields
        or "teamPlan" in fields
        or schema is alignment.SCHEMA
        else 240
    )


def ask(prompt, schema=None):
    try:
        return run_codex(prompt, schema)
    except subprocess.TimeoutExpired:
        duration = f"{codex_timeout(schema) // 60} minutes"
        raise ValueError(
            f"Codex did not finish within {duration}. No changes were applied. Retry or reduce the selected source material."
        ) from None


def run_codex(prompt, schema=None):
    check(CODEX, "Codex CLI unavailable.")
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "answer.txt"
        options = []
        if schema:
            spec = Path(tmp) / "schema.json"
            spec.write_text(json.dumps(schema), encoding="utf8")
            options = ["--output-schema", str(spec)]
        result = subprocess.run(
            [
                CODEX,
                "exec",
                "--model",
                "gpt-6.3-astra",
                "--config",
                'model_reasoning_effort="high"',
                *options,
                "--ephemeral",
                "--skip-git-repo-check",
                "--sandbox",
                "read-only",
                "-o",
                str(out),
                "-",
            ],
            cwd=tmp,
            input=prompt.encode(),
            capture_output=True,
            timeout=codex_timeout(schema),
        )
        check(
            result.returncode == 0 and out.exists(),
            "Codex failed. Check your CLI sign-in and connectivity.",
        )
        return out.read_text(encoding="utf8")


def api(b):
    action = b["action"]
    if action in ("startImport", "importStatus", "forgetImport"):
        root = ROOT
        return import_jobs.handle(
            root,
            b,
            atomic,
            lambda progress: (
                onboard.original_view(b, root, ask)
                if b.get("mapOriginal")
                else onboard.guide(b, root, ask, render, diffs)
                if b.get("guide")
                else onboard.prepare(b, root, ask, starter, progress)
            ),
            report_progress=True,
        )
    if action == "storage":
        with LOCK:
            return storage.report(ROOT)
    if action in ("cleanupPreview", "cleanupApply"):
        root = ROOT
        return import_jobs.handle(
            root,
            {**b, "action": "startImport"},
            atomic,
            lambda progress: storage.cleanup(root, b, progress, LOCK),
            report_progress=True,
        )
    if action == "catalog":
        return catalog()
    if action == "role":
        return {"answer": ask(review.role_prompt(b))}
    if action == "pickFolder":
        return folders.pick(b.get("initial", ""))
    if action == "matchFolder":
        return {
            "paths": folders.matches(
                b["name"], b["entries"], folders.locations(b.get("recent", []))
            )
        }
    if action == "inspect":
        return workflow.inspect(b["path"], ROOT, b.get("reset"))
    if action == "originalView":
        return onboard.original_view(b, ROOT)
    if action == "readSource":
        src, files, docs, *_ = workflow.sources(b, ROOT)
        return {"body": docs[b["file"]]}
    if action == "prepare":
        return onboard.prepare(b, ROOT, ask, starter)
    if action in ("preview", "import", "resetPreview", "resetProject"):
        p = b["p"]
        p["process"] = workflow.process_text(p["flow"])
        docs = render(p)
        edits = b.get("edits", {})
        if edits:
            originals = workflow.sources(b, ROOT)[2]
            onboard.check_edits(b, originals, edits)
            docs.update(edits)
        if action == "preview":
            return docs
        src, files, originals, skipped, size, digest = workflow.sources(b, ROOT)
        check(
            p.get("references")
            == [f for f in originals if b["modes"][f] == "reference"],
            "Classifications changed. Rebuild the draft.",
        )
        check(
            b.get("preview") == docs,
            "Review the updated draft before importing. Choose Back, then Continue.",
        )
    if action == "draft":
        return {
            "answer": ask(
                "Draft a concise Markdown PRD and a recommended team, role prompts and workflow for this brief. No tools. Separate assumptions and suggestions from requirements.\n"
                + b["brief"]
            )
        }
    with LOCK:
        if action in ("discardPreview", "discardApply"):
            return storage.discard_import(ROOT, b)
        if action == "library":
            return stacks.library(ROOT)
        states = list((ROOT / ".state").glob("*.json"))
        if action == "removedProjects":
            rows = []
            for index in (ROOT / ".removed").glob("*.json"):
                old = json.loads(index.read_bytes())
                rows.append(
                    dict(
                        id=old["id"],
                        name=old["p"]["name"],
                        path=old.get("live")
                        or old.get("source")
                        or ("" if "archive" in old else str(folder_path(old))),
                    )
                )
            return rows
        if action == "removeProject":
            index, old = workflow.reset_record(ROOT, dict(id=b["id"]))
            check(
                old["rev"] == b["rev"], "Project changed. Refresh before removing it."
            )
            retire(index)
            return dict(next=next((x.stem for x in states if x != index), None))
        if action in ("resetPreview", "resetProject"):
            s = onboard_live(b, states, docs)
            if action == "resetPreview":
                return s
        elif action == "import":
            check(not b.get("reset"), "Review the reset before continuing.")
            s = create(p, (src, files, originals, b["modes"], edits))
        elif action == "create":
            s = create(starter(b["name"], b["goal"], b["audience"], b["size"]))
        elif not states:
            if any((ROOT / ".removed").glob("*.json")):
                check(action == "load", "This project was removed.")
                return dict(empty=True, id="", rev=0, projects={}, p={}, pending={})
            s = create(
                starter(
                    "Atlas",
                    "Plan a road trip with friends on a shared interactive map.",
                    "Small groups of travelers",
                    "Studio",
                )
            )
            s["sample"] = True
            atomic(
                folder(s) / RULES,
                s["docs"][RULES]
                + "\n- [Project] Always request design approval for every change. — Based on one checkout review.\n",
            )
        else:
            key = b.get("id") or states[0].stem
            check(re.fullmatch("[a-f0-9]{32}", key))
            s = json.loads(
                (ROOT / ".state" / (key + ".json")).read_text(encoding="utf8")
            )
        checkpoint(s)
        pending = scan(s)
        if action in (
            "save",
            "savePreview",
            "linkPreview",
            "linkLive",
            "alignTeam",
            "stack",
            "stackPreview",
            "libraryEdit",
            "resolve",
            "approve",
            "ask",
            "flow",
            "flowCheck",
            "auditFlow",
            "auditRules",
            "startChat",
            "interview",
            "compare",
            "rollback",
        ):
            check(
                b["rev"] == s["rev"],
                "Files changed. Refresh and review the latest version first.",
            )
            if action in ("linkPreview", "linkLive"):
                result = link_live(s, b, states)
                if result is not None:
                    return result
            if action == "libraryEdit":
                return stacks.edit_library(ROOT, atomic, s["p"], b)
            if action in ("stack", "stackPreview", "alignTeam"):
                updated, title, selectedStack = stacks.change(s["p"], b, ROOT, validate)
                refs = {}
                if b["op"] in ("activate", "edit"):
                    active_change = (
                        b["op"] == "activate" or updated["team"] != s["p"]["team"]
                    )
                    if active_change:
                        managed = render(s["p"])
                        if (
                            b["op"] == "activate"
                            or action == "alignTeam"
                            or b.get("edits")
                        ):
                            conflicts = sorted(set(managed).intersection(pending))
                            check(
                                not conflicts,
                                "Review pending changes to "
                                + ", ".join(conflicts)
                                + " before aligning the team.",
                            )
                        # Outside edits stay pending and cannot become AI input or patch targets.
                        scope = set(managed).union(pending)
                        if action == "alignTeam":
                            return import_jobs.handle(
                                ROOT,
                                {**b, "action": "startImport"},
                                atomic,
                                lambda progress: alignment.prepare(
                                    s,
                                    updated,
                                    scope,
                                    ask=ask,
                                    feedback=b.get("feedback", ""),
                                    progress=progress,
                                ),
                                report_progress=True,
                            )
                        updated, refs = alignment.prepare(
                            s, updated, scope, b.get("edits", [])
                        )
                    updates = {**project_updates(s, updated), **refs}
                    changes = diffs(s["docs"], {**s["docs"], **updates})
                    # Large diffs can exceed the request limit if echoed back on approval.
                    digest = hashlib.sha256(
                        json.dumps(changes, sort_keys=True).encode()
                    ).hexdigest()
                    if action == "stackPreview":
                        warnings = (
                            stacks.warnings(
                                updated,
                                [
                                    n
                                    for w in processes.collection(updated)
                                    for n in w["flow"]
                                ],
                            )
                            if changes
                            else []
                        )
                        result = dict(changes=changes, warnings=warnings)
                        if changes:
                            result["digest"] = digest
                        return result
                    if (
                        b["op"] == "activate"
                        or "preview" in b
                        or refs
                        or b.get("edits")
                    ):
                        check(
                            b.get("preview") in (changes, digest),
                            "Review the updated team changes before saving.",
                        )
                check(action == "stack", "Invalid preview operation.")
                save(s, updated, title, refs)
            if action == "compare":
                return restore_version(s, b)
            if action == "rollback":
                restore_version(s, b)
            if action in ("flowCheck", "flow"):
                check(
                    PROCESS not in pending,
                    "Resolve the pending process edit in Review before publishing.",
                )
                updated, issues = processes.prepare(s, b)
                proposed = updated["process"]
                if not b.get("remove"):
                    issues += workflow.impact(s, b["flow"], proposed)
                if action == "flowCheck":
                    return dict(
                        diff=diffs(
                            {PROCESS: s["docs"][PROCESS]}, {PROCESS: proposed}
                        ).get(PROCESS, ""),
                        issues=issues,
                        proposed=proposed,
                    )
                check(
                    b.get("preview") == proposed,
                    "Review the current process before saving.",
                )
            if action == "flow":
                save(s, updated, "Updated project processes")
            if action in ("save", "savePreview"):
                check(
                    b["p"].get("workflows") == s["p"].get("workflows")
                    and b["p"]["process"] == s["p"]["process"],
                    "Review process changes in the process editor.",
                )
                handoff_changed = b["p"].get("focusedHandoff", False) != s["p"].get(
                    "focusedHandoff", False
                )
                if action == "savePreview" or "preview" in b or handoff_changed:
                    updates = project_updates(s, b["p"])
                    changes = diffs(s["docs"], {**s["docs"], **updates})
                    if action == "savePreview":
                        return dict(changes=changes)
                    check(
                        b.get("preview") == changes,
                        "Review the updated file changes again.",
                    )
                title = "Updated in Tenet"
                if b["p"]["rules"] != s["p"]["rules"]:
                    title = (
                        "Approved rule audit edits"
                        if b.get("source") == "audit"
                        else "Edited project rules"
                    )
                elif b["p"]["prd"] != s["p"]["prd"]:
                    title = "Edited project brief"
                if handoff_changed:
                    title = (
                        "Updated handoff and rules"
                        if b["p"]["rules"] != s["p"]["rules"]
                        else "Updated handoff instructions"
                    )
                save(s, b["p"], title)
            elif action == "approve":
                check(b["file"] in review.EDITABLE and b["file"] in s["observed"])
                resolve(s, b["file"], True, b["revision"], from_chat=True)
            elif action == "resolve":
                check(b["file"] in pending)
                resolve(s, b["file"], b["accept"], b.get("revision"))
            pending = scan(s)
        if action in ("startChat", "interview", "auditRules"):

            def work():
                if action == "auditRules":
                    return review.audit_rules(s, pending, b, ask)
                if action == "interview":
                    return processes.interview(s, b, ask)
                return review.chat(s, pending, b, ask)

            return import_jobs.handle(
                ROOT, {**b, "action": "startImport"}, atomic, work
            )
        if action not in ("ask", "auditFlow"):
            projects = {
                x.stem: json.loads(x.read_text(encoding="utf8"))["p"]["name"]
                for x in (ROOT / ".state").glob("*.json")
            }
            return dict(
                **s,
                projects=projects,
                selectedStack=selectedStack if action == "stack" else None,
                versions=versions(s),
                flow=processes.collection(s["p"])[0]["flow"],
                path=str(folder(s)),
                pending=pending,
                alignmentConflicts=sorted(set(render(s["p"])).intersection(pending)),
                startupOption=FOCUSED_STARTUP
                if DEFAULT_STARTUP in s["docs"].get("HANDOFF.md", "")
                else None,
                codex=bool(CODEX),
            )
    if action == "auditFlow":
        docs = {f: s["docs"][f] for f in render(s["p"])}
        for ref in b.get("include", []):
            if ref in s["docs"]:
                docs[ref] = s["docs"][ref]
        if b.get("spec"):
            docs["Selected workflow"] = dict(settings=b["spec"], flow=b["flow"])
            b["feedback"] = (
                "Audit and return ONLY the selected workflow. Check for conflict with the other processes. Intent is a scoped preference. "
                + b.get("feedback", "")
            )
        elif b.get("flow"):
            docs[PROCESS] = workflow.process_text(b["flow"])
        return workflow.audit(ask, docs, b.get("feedback", ""))
    return review.review(s, pending, b, ask)


@contextmanager
def request_guard():
    # Managed Linux installs take the exclusive lock while switching releases.
    path = os.getenv("TENET_UPDATE_LOCK")
    if not path:
        yield
        return
    import fcntl

    with open(path, "a") as gate:
        try:
            fcntl.flock(gate, fcntl.LOCK_SH | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError("Tenet is updating. Refresh and retry shortly.") from None
        yield


class Handler(BaseHTTPRequestHandler):
    def send(self, data, kind="application/json", status=200):
        self.send_response(status)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        )
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/health":
            return self.send(
                json.dumps(
                    dict(
                        release=Path(__file__).resolve().parent.name
                        if os.getenv("TENET_UPDATE_LOCK")
                        else "local",
                        busy=import_jobs.busy(),
                        codex=bool(CODEX),
                    )
                ).encode()
            )
        if self.path not in (
            "/",
            "/app.js",
            "/canvas.js",
            "/edits.js",
            "/helper.js",
            "/stacks.js",
            "/stacks.css",
            "/process.js",
            "/import.js",
            "/guide.js",
            "/studio.js",
            "/studio.css",
            "/guide.css",
            "/workflow.css",
            "/assistant.js",
            "/markdown.js",
            "/style.css",
            "/team.css",
            "/workbench.css",
            "/guidance.css",
            "/shell.css",
            "/icons.js",
            "/inter.woff2",
            "/mark.svg",
        ):
            return self.send_error(404)
        file = WEB / ("index.html" if self.path == "/" else self.path[1:])
        if file.parent != WEB or not file.is_file():
            return self.send_error(404)
        self.send(
            file.read_bytes(),
            {
                ".html": "text/html",
                ".js": "text/javascript",
                ".css": "text/css",
                ".woff2": "font/woff2",
                ".svg": "image/svg+xml",
            }.get(file.suffix, "text/plain"),
        )

    def do_POST(self):
        host = f"127.0.0.1:{PORT}"
        if (
            self.path != "/api"
            or self.headers.get("Host") != host
            or self.headers.get("Origin") != "http://" + host
            or self.headers.get("Content-Type") != "application/json"
        ):
            return self.send_error(403)
        try:
            length = int(self.headers["Content-Length"])
            check(0 < length < 2000000)
            body = json.loads(self.rfile.read(length))
            with request_guard():
                self.send(json.dumps(api(body)).encode())
        except Exception as e:
            self.send(json.dumps({"error": str(e)}).encode(), status=400)


if __name__ == "__main__":
    print(f"Tenet http://127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
