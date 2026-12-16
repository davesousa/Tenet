"""Account for Tenet storage, verified duplicates and interrupted imports."""

import hashlib
import json
import os
from pathlib import Path

import workflow


def records(root):
    for bucket in (".state", ".removed", ".retired"):
        for index in (root / bucket).glob("*.json"):
            yield index, json.loads(index.read_bytes())


def files(path, cleanup=False):
    if not path.is_dir() or not workflow.allowed(path) or path.is_mount():
        return
    # Walk with directory entries to avoid resolving every asset's full path on Windows.
    todo = [path]
    while todo:
        here = todo.pop()
        if cleanup and (here / ".git").exists():
            continue
        with os.scandir(here) as children:
            for entry in children:
                if entry.is_symlink() or entry.is_junction():
                    continue
                if entry.is_dir(follow_symlinks=False):
                    if cleanup and entry.name.startswith("."):
                        continue
                    child = Path(entry.path)
                    if os.name == "nt" or not child.is_mount():
                        todo.append(child)
                elif entry.is_file(follow_symlinks=False):
                    yield Path(entry.path)


def inventory(root):
    entries = list(records(root))
    registered = {root / s["folder"] for _, s in entries}
    for path in root.iterdir():
        if (
            path in registered
            or path.name.startswith(".")
            or not workflow.allowed(path)
            or not path.is_dir()
        ):
            continue
        # Failed imports can leave a copy before the first project record is written.
        if not (path / workflow.ARCHIVE / "originals").is_dir():
            continue
        key = "orphan-" + hashlib.sha256(path.name.encode()).hexdigest()
        entries.append(
            (None, dict(id=key, folder=path.name, p=dict(name=path.name), archive={}))
        )
    return entries


def legacy(root, s):
    path = root / s["folder"]
    return (
        not s.get("docsOnly")
        and "archive" in s
        and path.parent == root
        and not path.name.startswith(".")
        and workflow.allowed(path)
        and (path / workflow.ARCHIVE / "originals").is_dir()
    )


def report(root):
    rows = []
    seen = set()
    entries = inventory(root)
    # A reset may share a folder name with an older registration.
    for index, s in sorted(entries, key=lambda row: not legacy(root, row[1])):
        key = s["id"]
        folder = root / s["folder"]
        metadata = index.stat().st_size if index else 0
        for d in (".versions", ".live-backups"):
            metadata += sum(f.stat().st_size for f in files(root / d / key))
        docs = other = 0
        owns = (
            folder.parent == root
            and folder not in seen
            and (
                legacy(root, s)
                or not s.get("live")
                or Path(s["live"]) == folder
                or s.get("docsOnly")
                and (folder / workflow.ARCHIVE).is_dir()
            )
        )
        if owns:
            seen.add(folder)
            for f in files(folder):
                if f.suffix.lower() in (".md", ".mdx", ".markdown"):
                    docs += f.stat().st_size
                else:
                    other += f.stat().st_size
        rows.append(
            dict(
                id=key,
                name=s["p"]["name"],
                status={
                    ".state": "Active",
                    ".removed": "Removed",
                    ".retired": "Previous",
                }[index.parent.name]
                if index
                else "Unregistered copy",
                metadata=metadata,
                docs=docs,
                other=other,
                folder=str(folder) if owns else "",
                source=s.get("source") or s.get("live") or "",
                legacy=bool(owns and other and legacy(root, s)),
                orphan=index is None,
            )
        )
    return sorted(
        rows, key=lambda row: row["other"] + row["docs"] + row["metadata"], reverse=True
    )


def identity(path):
    st = path.stat()
    return (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns)


def discard_import(root, request):
    """Called under the project lock. Only server-discovered orphans qualify."""
    entries = inventory(root)
    folder = next(
        (
            root / s["folder"]
            for index, s in entries
            if index is None and s["id"] == request["project"]
        ),
        None,
    )
    if not folder or folder.parent != root or folder.is_mount():
        raise ValueError("Only unregistered import copies can be deleted.")
    for _, state in entries:
        for key in ("source", "live"):
            if state.get(key):
                path = Path(state[key]).resolve()
                if path == folder or folder in path.parents or path in folder.parents:
                    raise ValueError(
                        "This folder overlaps a project source or live folder."
                    )

    digest = hashlib.sha256(str(folder).encode())
    items = []
    size = 0
    dirs = []

    def inspect(path):
        nonlocal size
        before = identity(path)
        dirs.append((path, before))
        with os.scandir(path) as scan:
            children = sorted(scan, key=lambda e: (e.name == workflow.ARCHIVE, e.name))
        for entry in children:
            child = Path(entry.path)
            if (
                entry.name.lower() == ".git"
                or entry.is_symlink()
                or entry.is_junction()
            ):
                raise ValueError(
                    "This copy contains Git data or links. Deletion blocked."
                )
            # Windows volume mount points are junctions, rejected above.
            if entry.is_dir(follow_symlinks=False) and (
                os.name == "nt" or not child.is_mount()
            ):
                inspect(child)
            elif entry.is_file(follow_symlinks=False):
                info = identity(child)
                items.append((child, info))
                size += info[2]
            else:
                raise ValueError(
                    "This copy contains a mount or special file. Deletion blocked."
                )
        if before != identity(path):
            raise ValueError("Folder changed while scanning. Review it again.")

    inspect(folder)
    for path, info in dirs + items:
        digest.update(json.dumps([str(path), info]).encode())
    token = digest.hexdigest()
    if request["action"] == "discardPreview":
        return dict(token=token, folder=str(folder), count=len(items), size=size)
    if (
        request["action"] != "discardApply"
        or request.get("confirm") != folder.name
        or request.get("token") != token
    ):
        raise ValueError("Folder name or contents changed. Review the copy again.")
    # Never recursively remove an unchecked tree. New files must survive a race.
    removed = 0
    try:
        for path, info in items:
            if not workflow.allowed(path) or identity(path) != info:
                raise OSError("File changed")
            path.unlink()
            removed += 1
        for path, info in reversed(dirs):
            if not workflow.allowed(path) or identity(path)[:2] != info[:2]:
                raise OSError("Directory changed")
            path.rmdir()
    except OSError as error:
        raise ValueError(
            f"Deletion stopped after {removed} files. Check for changed or locked files in {folder}."
        ) from error
    return dict(count=removed, size=size)


def matching(file, original):
    if not (
        workflow.allowed(file) and workflow.allowed(original) and original.is_file()
    ):
        return None
    a, b = identity(file), identity(original)
    if a[:2] == b[:2] or a[2] != b[2] or file.stat().st_nlink != 1:
        return None
    with file.open("rb") as left, original.open("rb") as right:
        while True:
            part = left.read(1024 * 1024)
            if part != right.read(len(part)) or not part:
                break
    if not part and a == identity(file) and b == identity(original):
        return a, b


def cleanup(root, request, progress, lock):
    src = Path(request["source"])
    if (
        not src.is_absolute()
        or not src.is_dir()
        or not workflow.allowed(src)
        or src == root
        or src in root.parents
        or root in src.parents
        or src == Path(src.anchor)
    ):
        raise ValueError("Choose the original project folder outside Tenet storage.")

    def check_folder():
        entries = inventory(root)
        state = next((s for _, s in entries if s["id"] == request["project"]), None)
        if not state or not legacy(root, state):
            raise ValueError("Only legacy import copies can be cleaned.")
        folder = root / state["folder"]
        if (
            folder.is_mount()
            or (folder / ".git").exists()
            or any(s.get("live") and Path(s["live"]) == folder for _, s in entries)
        ):
            raise ValueError(
                "This folder is a checkout or live project. No cleanup is available."
            )
        return folder

    with lock:
        folder = check_folder()
    matches = {}
    skipped = 0
    for i, file in enumerate(files(folder, True)):
        if file.suffix.lower() in (".md", ".mdx", ".markdown") or file.name.startswith(
            "."
        ):
            continue
        rel = file.relative_to(folder).as_posix()
        if i % 100 == 0:
            progress(f"Comparing files · {i:,} scanned")
        try:
            pair = matching(file, src / rel)
        except OSError:
            pair = None
        if pair:
            matches[rel] = pair
        else:
            skipped += 1
    token = hashlib.sha256(
        json.dumps([str(folder), str(src), matches], sort_keys=True).encode()
    ).hexdigest()
    if request["action"] == "cleanupPreview":
        return dict(
            token=token,
            paths=sorted(matches),
            size=sum(a[2] for a, b in matches.values()),
            skipped=skipped,
        )
    if request.get("token") != token:
        raise ValueError(
            "Files changed since comparison. Compare again before cleanup."
        )
    count = size = 0
    with lock:
        if folder != check_folder():
            raise ValueError("Project changed. Compare again.")
        for rel, (a, b) in matches.items():
            file, original = folder / rel, src / rel
            try:
                if (
                    not workflow.allowed(file)
                    or not workflow.allowed(original)
                    or a != identity(file)
                    or b != identity(original)
                ):
                    skipped += 1
                    continue
                file.unlink()
                count += 1
                size += a[2]
            except OSError:
                skipped += 1
    return dict(count=count, size=size, skipped=skipped)
