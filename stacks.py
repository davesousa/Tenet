"""Project teams and portable snapshots. Only the active team is published."""

import copy
import json
import re
import uuid

DEFAULT = {"id": "main", "name": "Project team"}


def active(p):
    return p.get("stack", DEFAULT)


def available(p):
    return [{**active(p), "team": p["team"]}, *p.get("alternates", [])]


def find(items, key):
    for entry in items:
        if entry["id"] == key:
            return entry
    raise ValueError("This stack is no longer available. Refresh and try again.")


def unique(raw, items, exclude=None):
    name = raw.strip()
    if not name or len(name) > 64 or not name.isprintable():
        raise ValueError("Choose a stack name of 1–64 characters.")
    if any(
        row["id"] != exclude and row["name"].casefold() == name.casefold()
        for row in items
    ):
        raise ValueError("This name is already in use. Choose another name.")
    return name


def preset(key):
    team = []

    def add(name, parent, prompt, setup=None, pool=False):
        harness, model, thinking = setup or ("Inherit", "Inherit", "Inherit")
        agent = dict(
            id=str(len(team)),
            parent=parent,
            name=name,
            prompt=prompt,
            color=len(team) % 7,
            harness=harness,
            model=model,
            thinking=thinking,
        )
        if pool:
            agent["multi"] = True
        team.append(agent)

    if key == "solo":
        add(
            "Orchestrator",
            "",
            "Own planning, implementation, verification and delivery. Report the evidence and any remaining gaps.",
        )
        return team
    if key not in ("efficiency", "allout"):
        raise ValueError("Unknown starter stack.")
    astra = ("Codex CLI", "gpt-6.3-astra", "high")
    opus = ("Claude Code", "claude-opus-5-5", "high")
    add(
        "Orchestrator",
        "",
        "Choose a clear owner for each independent task. Coordinate dependencies, integrate results and verify the outcome. Use only the roles needed.",
    )
    if key == "efficiency":
        add(
            "Builder",
            "0",
            "Implement the assigned slice, run focused checks and return a compact summary with evidence.",
            ("OpenCode", "vercel/deepseek/deepseek-v4.1-flash-1017", "low"),
            True,
        )
        team[-1]["limit"] = 2
        add(
            "Reviewer",
            "0",
            "Review the integrated changes for correctness and regressions. Return prioritized findings with evidence.",
            astra,
        )
    else:
        add(
            "Engineering Lead",
            "0",
            "Plan interfaces, separate independent implementation tasks and integrate the resulting work.",
            astra,
        )
        add(
            "Design Lead",
            "0",
            "Own user flows and interaction decisions. Coordinate interface work against project standards.",
            opus,
        )
        add(
            "Quality Lead",
            "0",
            "Identify risks, coordinate independent checks and verify the integrated result.",
            astra,
        )
        add(
            "Developer",
            "1",
            "Implement one bounded work package and report tests, interfaces and unresolved issues.",
            astra,
            True,
        )
        add(
            "Architect",
            "1",
            "Check contracts, dependencies and integration risks for complex changes.",
            opus,
        )
        add(
            "UI Designer",
            "2",
            "Deliver component states, interactions and accessibility details for the assigned surface.",
            opus,
            True,
        )
        add(
            "Researcher",
            "2",
            "Investigate specific design questions and summarize evidence and tradeoffs.",
            ("Antigravity", "gemini-4-neon", "high"),
        )
        add(
            "Tester",
            "3",
            "Exercise one distinct risk area and return reproducible evidence.",
            astra,
            True,
        )
        add(
            "Reviewer",
            "3",
            "Review integrated changes for regressions and scope drift.",
            opus,
        )
    return team


def validate_slots(team):
    parents = {a["parent"] for a in team}
    for a in team:
        if type(a.get("multi", False)) is not bool:
            raise ValueError("Choose a valid worker type.")
        if a.get("multi") and (not a["parent"] or a["id"] in parents):
            raise ValueError(
                "Multi-agent slots must be workers without direct reports."
            )
        limit = a.get("limit")
        if limit is not None and (
            not a.get("multi")
            or type(limit) is not int
            or limit < 1
            or limit > 9007199254740991
        ):
            raise ValueError(
                "Use a positive whole number for the concurrent worker limit, or leave it blank."
            )


def policy(p):
    label = active(p)["name"]
    if len(p["team"]) == 1:
        return f"Active stack: {label}. Solo mode. The active agent does all work, including checks. Do not delegate or launch subagents."
    return f"Active stack: {label}. Use only the current roles and worker limits in docs/TEAM.md when delegation is authorized. Respect any stricter project and harness limits."


def slot_text(agent, parent):
    if not agent.get("multi"):
        return ""
    limit = agent.get("limit")
    line = (
        f"Multi-agent slot managed by {parent}. Choose the number of instances needed for independent work. "
        "Use the same role prompt and model settings for each instance. Assign distinct work, avoid overlapping edits and integrate results."
    )
    if limit:
        line += f" Maximum {limit} concurrent instances of this slot across the task. Before dispatch, {parent} must build a work queue of focused tasks and dependencies. Track pending, running and completed work. Dispatch ready tasks only as slots become free. Never exceed the limit, including retries."
    else:
        line += " No stack-specific maximum. Use only as many workers as the task warrants, within available capacity."
    return "\n\n" + line


def library(root):
    path = root / ".stacks.json"
    return json.loads(path.read_bytes()) if path.exists() else dict(rev=0, items=[])


def edit_library(root, atomic, p, b):
    data = library(root)
    if data["rev"] != b["libraryRev"]:
        raise ValueError("The shared library changed. Reopen it before editing.")
    items = data["items"]
    op = b["op"]
    if op == "publish":
        item = find(available(p), b["key"])
        items.append(
            dict(
                id=uuid.uuid4().hex,
                name=unique(b["name"], items),
                team=item["team"],
                favorite=True,
            )
        )
    else:
        item = find(items, b["key"])
        if op == "remove":
            items.remove(item)
        elif op == "star":
            item["favorite"] = not item["favorite"]
        elif op == "update":
            item["team"] = find(available(p), b["source"])["team"]
        elif op == "rename":
            item["name"] = unique(b["name"], items, item["id"])
        else:
            raise ValueError("Unknown library operation.")
    data["rev"] += 1
    atomic(root / ".stacks.json", json.dumps(data, ensure_ascii=False))
    return data


def change(p, b, root, validate):
    items = copy.deepcopy(available(p))
    op, key = b["op"], b.get("key")
    if op == "add":
        source = b["source"]
        if source == "library":
            data = library(root)
            if data["rev"] != b["libraryRev"]:
                raise ValueError("Refresh the library before copying this stack.")
            team = find(data["items"], key)["team"]
        elif source == "copy":
            team = find(items, key)["team"]
        else:
            team = preset(source)
        row = dict(id=uuid.uuid4().hex, name=unique(b["name"], items), team=team)
        items.append(row)
        verb = "Created"
    else:
        row = find(items, key)
        if op == "edit":
            row["team"] = b["team"]
            verb = "Edited"
        elif op == "rename":
            row["name"] = unique(b["name"], items, key)
            verb = "Renamed"
        elif op == "delete":
            if row is items[0]:
                raise ValueError("Activate another stack before deleting this one.")
            items.remove(row)
            verb = "Deleted"
        elif op == "activate":
            items.remove(row)
            items.insert(0, row)
            verb = "Activated"
        else:
            raise ValueError("Unknown stack operation.")
    validate({**p, "team": row["team"]})
    first = items[0]
    result = {**p, "team": first["team"], "alternates": items[1:]}
    if first["id"] != DEFAULT["id"] or "stack" in p or row is first:
        result["stack"] = dict(id=first["id"], name=first["name"])
    return (
        result,
        f"{verb} stack · {row['name']}",
        row["id"] if op != "delete" else first["id"],
    )


def warnings(p, flow):
    messages = []
    names = {a["name"].casefold() for a in p["team"]}
    owners = sorted(
        {step["owner"] for step in flow if step["owner"].casefold() not in names}
    )
    if owners:
        messages.append(
            "Process owners outside this stack: "
            + ", ".join(owners)
            + ". Review those assignments in Process."
        )
    for rule in p["rules"]:
        text = rule["text"]
        if len(names) > 1 and re.search(
            r"\b(no|never|without|avoid|not)\b.*\b(delegat\w*|sub[- ]?agents?)\b|\bsolo\b",
            text,
            re.I,
        ):
            messages.append("This rule may restrict delegation: " + text)
        if len(names) == 1 and re.search(
            r"\b(must|always|require\w*)\b.*\b(delegat\w*|sub[- ]?agents?|independent review)\b",
            text,
            re.I,
        ):
            messages.append("This rule may require another agent: " + text)
    return messages
