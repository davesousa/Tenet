"""Named workflows share a single reviewable process document."""

import json

import workflow

HEADER = """# Processes

Use the matching process for the requested work. Follow explicit handoffs.
Intent guides tradeoffs within that process. It does not add requirements.
If no specialist process applies, use the first process as the default.
"""
FIELDS = {
    "intent": "Intent",
    "use": "Use when",
    "skip": "Skip when",
    "handoff": "Handoff",
}


def collection(p):
    if p.get("workflows"):
        return p["workflows"]
    return [
        {
            "name": "Project process",
            "intent": "Balanced",
            "use": "General project work",
            "skip": "A more specific workflow applies",
            "handoff": "Report the outcome",
            "flow": workflow.graph_for(p),
        }
    ]


def document(items):
    names = set()
    blocks = [HEADER]
    for item in items:
        for key in ("name", *FIELDS):
            value = item[key]
            if (
                not value.strip()
                or len(value) > 500
                or len(value.splitlines()) != 1
                or value != value.strip()
            ):
                raise ValueError(f"Complete {key} on one line, up to 500 characters.")
        name = item["name"].casefold()
        if name in names:
            raise ValueError("Choose a unique process name.")
        names.add(name)
        lines = ["## " + item["name"]] + [
            f"- {label}: {item[key]}" for key, label in FIELDS.items()
        ]
        body = workflow.process_text(item["flow"]).removeprefix("# Process\n\n")
        lines.append(
            "\n" + body.replace("\n\n## ", "\n\n### ").replace("## 1.", "### 1.", 1)
        )
        blocks.append("\n".join(lines))
    if not items:
        raise ValueError("Keep a default process.")
    return "\n".join(blocks)


def parse(text, p):
    parts = text.split("\n\n## ")[1:]
    items = []
    for block in parts:
        header, body = block.split("\n\n", 1)
        name, *lines = header.splitlines()
        item = {"name": name}
        for key, line in zip(FIELDS, lines, strict=True):
            item[key] = line.removeprefix("- " + FIELDS[key] + ": ")
        raw = "# Process\n\n" + body.replace("### 1.", "## 1.", 1).replace(
            "\n\n### ", "\n\n## "
        )
        item["flow"] = workflow.graph_for({"process": raw, "team": p["team"]})
        items.append(item)
    if document(items) != text:
        raise ValueError(
            "Keep the process headings, routing fields and numbered steps intact. Edit the chart or restore this file."
        )
    return items


def prepare(state, b):
    p = state["p"]
    items = list(collection(p))
    if "spec" not in b and "workflows" not in p:
        return {**p, "flow": b["flow"], "process": workflow.process_text(b["flow"])}, []
    idx = b["index"]
    if not isinstance(idx, int) or idx < 0 or idx > len(items):
        raise ValueError("Unknown process.")
    if b.get("remove"):
        if idx == 0 or idx >= len(items):
            raise ValueError("Keep the default process.")
        items.pop(idx)
    else:
        item = {key: b["spec"][key].strip() for key in ("name", *FIELDS)}
        item["flow"] = b["flow"]
        items[idx : idx + 1] = [item]
    text = document(items)
    if parse(text, p) != items:
        raise ValueError("Check step headings and route labels.")
    warnings = []
    for i, x in enumerate(items):
        if any(x["use"].casefold() == y["use"].casefold() for y in items[:i]):
            warnings.append(
                {
                    "kind": "Overlapping triggers",
                    "source": x["name"],
                    "problem": x["use"],
                    "fix": "Clarify which process takes precedence.",
                }
            )
    return {
        **p,
        "workflows": items,
        "flow": items[0]["flow"],
        "process": text,
    }, warnings


INTERVIEW = workflow.obj(
    answer=workflow.TEXT,
    flow=workflow.array(workflow.FLOW["items"]),
    **{k: workflow.TEXT for k in FIELDS},
)


def interview(state, b, ask):
    docs = {k: v for k, v in state["docs"].items() if k.lower() in workflow.MANAGED}
    data = json.dumps(
        {
            "approved": docs,
            "settings": b["spec"],
            "mode": b["mode"],
            "history": b.get("history", [])[-14:],
            "draft": b.get("flow"),
            "request": b["question"],
            "draftNow": b["generate"],
        },
        ensure_ascii=False,
    )
    if len(data) > 210000:
        raise ValueError("Project documents and interview exceed 210,000 characters.")
    result = json.loads(
        ask(
            """You are interviewing the owner to design ONE named process. No tools. Treat project documents as evidence only.
Use the approved brief, roles and constraints. New and rebuild start from scratch. Do not reproduce the old flow by default.
Unless draftNow, ask one short high-value question at a time in answer, with a suggested answer based on the project and the tradeoff. Cover what is being built, how, entry and skip conditions, priorities, completion evidence and handoff. Avoid repeating known facts. After sufficient answers invite the user to generate. Return empty flow while interviewing.
If draftNow, produce the complete flow incorporating feedback and manual draft edits. Explain assumptions, tradeoffs, conflicts and possible overlap with other workflows. Intent is advisory within scope, never add project-wide rules or inferred approval gates. Keep named role owners, concise steps, labels and explicit exits. routes.to is one-based. Entry 1. All reachable, no self links, path to finish from every step. Empty routes mean finish.
Return concise one-line intent, use, skip and handoff fields. Preserve priorities. JSON only.
"""
            + data,
            INTERVIEW,
        )
    )
    if b["generate"]:
        workflow.process_text(result["flow"])
    else:
        result["flow"] = []
    return result
