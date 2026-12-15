"""Read only model names, IDs and reasoning choices from T3's local catalogs."""

import json
from pathlib import Path

CACHE = Path.home() / ".t3-local/home/caches"
FALLBACK = Path(__file__).with_name("models.json")
PROVIDERS = {
    "codex": "Codex CLI",
    "claudeAgent": "Claude Code",
    "cursor": "Grok Build (Cursor)",
    "antigravity": "Antigravity",
    "opencode": "OpenCode",
    "kiro": "Kiro",
    "muse": "Muse Code",
    "pi": "Pi",
    "fx": "fx",
    "grok": "Grok",
}


def read_models(path):
    source = json.loads(path.read_bytes())
    models = []
    for m in source["models"]:
        slug, name = m["slug"], m["name"] or m["slug"]
        if path.stem == "opencode":
            if not (
                slug.startswith("vercel/meta/muse-ember")
                or (slug.startswith("vercel/deepseek/") and "pareto" in name.lower())
            ):
                continue
            name = "Vercel · " + name
        options = next(
            (
                d["options"]
                for d in (m.get("capabilities") or {}).get("optionDescriptors", [])
                if d["id"] in ("effort", "reasoningEffort", "thought_level", "variant")
            ),
            [],
        )
        models.append(
            {
                "id": slug,
                "label": name,
                "levels": [
                    [o["id"], o["label"]] for o in options if o["id"] != "t3:default"
                ],
            }
        )
    return models


def catalog():
    result = json.loads(FALLBACK.read_bytes()) if FALLBACK.exists() else {}
    for key, label in PROVIDERS.items():
        try:
            current = read_models(CACHE / (key + ".json"))
            if current:
                result[label] = current
            else:
                result.setdefault(label, [])
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            continue
    return result
