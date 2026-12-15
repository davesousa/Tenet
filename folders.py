"""Local native directory selection and bounded matching for browser drops."""

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path


def pick(initial=""):
    # Tk must own its event loop. Keep it out of the HTTP worker threads.
    result = subprocess.run(
        [sys.executable, str(Path(__file__).resolve()), initial],
        capture_output=True,
        check=False,
    )
    if result.returncode:
        raise ValueError(
            "The system picker needs Python with Tk and a desktop session. You can paste a folder path instead."
        )
    return {"path": json.loads(result.stdout)}


def locations(recent):
    home = Path.home()
    roots = [
        home,
        home / "Desktop",
        home / "Documents",
        home / "Downloads",
        Path(tempfile.gettempdir()),
    ]
    if os.name == "nt":
        import ctypes

        for drive in os.listdrives():
            if ctypes.windll.kernel32.GetDriveTypeW(drive) == 3:
                roots.append(Path(drive))
    for root in roots:
        yield root
        for nested in ("Projects", "Code", "Dev", "Repos", "GitHub", "source/repos"):
            yield root / nested
    for item in recent[:10]:
        path = Path(item)
        if path.is_absolute():
            yield path.parent
            yield path


def simple_name(value):
    return (
        bool(value)
        and value not in (".", "..")
        and not any(c in value for c in ("/", chr(92), ":", chr(0)))
    )


def matches(name, entries, roots):
    if (
        not simple_name(name)
        or not entries
        or len(entries) > 100
        or not all(simple_name(x) for x in entries)
    ):
        return []
    candidates = set()
    for root in roots:
        for path in (root / name, root / name / name):
            try:
                if path.is_dir() and all((path / x).exists() for x in entries):
                    candidates.add(path.resolve())
            except OSError:
                continue
    return sorted(map(str, candidates))


def native(initial):
    import tkinter as tk
    from tkinter import filedialog

    root = tk.Tk()
    root.withdraw()
    try:
        root.attributes("-topmost", True)
        start = Path(initial) if initial else Path.home()
        return filedialog.askdirectory(
            parent=root,
            title="Choose a project folder for Tenet",
            mustexist=True,
            initialdir=str(start if start.is_dir() else Path.home()),
        )
    finally:
        root.destroy()


if __name__ == "__main__":
    print(json.dumps(native(sys.argv[1])))
