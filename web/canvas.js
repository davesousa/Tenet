// Layout and draft data are scoped to the project and stack in this browser.
let positions = {},
  editing = null,
  selected = null,
  models = {},
  layoutKey = "",
  moving = false,
  handMode = false;
const cardW = 216,
  cardH = 160,
  rowH = 286;
const currentTeam = () => editing?.team || stackTeam();
const inherit = (a) => a.harness === "Inherit";
function modelName(a) {
  if (inherit(a)) return a.parent ? "Parent chat" : "Active chat";
  return models[a.harness]?.find((m) => m.id === a.model)?.label || a.model;
}
const teamKey = () => JSON.stringify([s.id, shownStack().id]);
const teamDraftKey = (id = shownStack().id) =>
  "tenet-team-draft:" + JSON.stringify([s.id, id]);
const sameTeamData = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function changedRoles(before, after) {
  const prev = new Map(before.map((a) => [a.id, a]));
  const next = new Map(after.map((a) => [a.id, a]));
  return Array.from(new Set([...prev.keys(), ...next.keys()]))
    .map((id) => [prev.get(id), next.get(id)])
    .filter(([a, b]) => !sameTeamData(a, b));
}
function hasTeamDraft() {
  return !!editing && !sameTeamData(editing.team, stackTeam());
}
function checkpointTeam() {
  if (!editing) return true;
  try {
    if (hasTeamDraft())
      localStorage.setItem(
        teamDraftKey(),
        JSON.stringify({ base: stackTeam(), team: editing.team }),
      );
    else localStorage.removeItem(teamDraftKey());
    return true;
  } catch {
    return !hasTeamDraft();
  }
}
function readTeamState(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function team() {
  const key = "tenet-map-v2:" + teamKey();
  if (key !== layoutKey) {
    layoutKey = key;
    positions = readTeamState(key, null);
    if (!positions) {
      // Scale existing layouts to leave room for the taller role cards.
      const suffix = shownStack().id === "main" ? "" : "-" + shownStack().id;
      const old = readTeamState("swarm-map-" + s.id + suffix, {});
      positions = Object.fromEntries(
        Object.entries(old)
          .filter(
            ([, point]) =>
              Array.isArray(point) &&
              point.length === 2 &&
              point.every(Number.isFinite),
          )
          .map(([id, [left, top]]) => [id, [left, (top * rowH) / 194]]),
      );
    }
    handMode = false;
  }
  const saved = readTeamState(teamDraftKey(), null);
  if (!editing && saved?.team && sameTeamData(saved.base, stackTeam()))
    editing = { team: saved.team };
  const outdated =
    !editing && saved?.team && !sameTeamData(saved.base, stackTeam());
  if (currentTeam().some((a) => !positions[a.id])) arrange();
  const bar =
    view === "Map"
      ? `<div class="mapKit teamDock" role="group" aria-label="Team tools">
    ${btn("teamSelect", "", "mouse-pointer-2", "", "Select and move roles")}
    ${btn("teamHand", "", "hand", "", "Pan canvas")}
    ${btn("teamList", "", "list", "", "List view")}
    ${btn("arrange", "", "network", "", "Auto-arrange team")}${historyButtons()}</div>
    <div id="stage" aria-label="Team map"><div id="world"></div></div>
    <div class="mapZoom teamDock">${btn("fit", "", "maximize", "", "Fit team")}
    ${btn("minus", "", "zoom-out", "", "Zoom out")}
    <button type="button" data-act="reset" id="pct" title="Reset zoom"></button>
    ${btn("plus", "", "zoom-in", "", "Zoom in")}
    ${btn("add", "", "plus", "", "Add role")}${teamSaveBadge()}</div>`
      : `<div class="teamListHead"><h2>Team</h2><span id="teamCount">${roleCount(currentTeam())}</span><div class="spacer"></div>${historyButtons()}${btn("teamMap", "Map", "network")}${btn("add", "Add role", "plus", "primary")}</div><div id="teamRows">${teamRows()}</div>`;
  return `<div class="teamSpace ${view === "List" ? "listSpace" : ""} ${handMode ? "panMode" : ""}">${bar}
    ${view === "List" ? teamSaveBadge() : ""}
    <div id="teamEdits" class="teamDock">${editBar()}</div>
    ${outdated ? `<div class="teamConflict teamDock">Saved team changed. ${btn("teamConflict", "Review old draft")}</div>` : ""}
  </div>`;
}
function roleTitle(a) {
  return (a.name || "New role") + (a.multi ? " ×" + (a.limit || "∞") : "");
}
function teamRows() {
  return currentTeam()
    .map(
      (a) =>
        `<button class="teamRow" type="button" data-act="agent:${esc(a.id)}" aria-pressed="${selected === a.id}">${avatar(a)}<strong>${esc(roleTitle(a))}</strong><span>${esc(a.parent ? "Reports to " + (currentTeam().find((t) => t.id === a.parent)?.name || "New role") : "Project lead")}</span><span>${esc(inherit(a) ? "Inherit" : modelName(a))}</span>${icon("pencil")}</button>`,
    )
    .join("");
}
function editBar() {
  if (!editing) return "";
  const count = changedRoles(stackTeam(), editing.team).length;
  return count
    ? `${btn("teamDiscard", "", "rotate-ccw", "flat", "Discard team edits")}<span role="status">${count} role${count === 1 ? "" : "s"} edited</span>
  ${btn("teamReview", "Review changes", "", "primary")}`
    : "";
}
function updateTeam(input) {
  recordEdit(input);
  const wasDirty = !!$("#teamEdits .primary");
  const saved = checkpointTeam();
  showTeamSave(saved);
  $("#teamEdits").innerHTML =
    editBar() +
    (saved ? "" : '<strong role="alert">Draft only in memory</strong>');
  if (wasDirty !== hasTeamDraft()) renderRail();
  graph();
}
function arrange() {
  // Keep siblings together with additional space between different branches.
  const parents = new Set(currentTeam().map((a) => a.parent));
  const root = currentTeam().find((a) => !a.parent);
  const wide =
    currentTeam().filter((a) => a.parent === root.id).length === 2 &&
    currentTeam().filter((a) => !parents.has(a.id)).length <= 3;
  let cursor = 0,
    previous;
  function place(a, depth) {
    const kids = currentTeam()
      .filter((b) => b.parent === a.id)
      .map((b) => place(b, depth + 1));
    let left;
    if (kids.length) left = (kids[0] + kids.at(-1)) / 2;
    else {
      if (previous)
        cursor += previous === a.parent ? cardW + 36 : wide ? 556 : 408;
      left = cursor;
      previous = a.parent;
    }
    positions[a.id] = [left, depth * rowH];
    return left;
  }
  place(root, 0);
}
function graph() {
  const world = $("#world");
  if (!world) {
    if ($("#teamRows")) {
      $("#teamRows").innerHTML = teamRows();
      $("#teamCount").textContent = roleCount(currentTeam());
      paint();
    }
    return;
  }
  world.innerHTML =
    '<svg class="edges" width="1" height="1" aria-hidden="true"></svg>' +
    currentTeam()
      .map((a) => {
        const [left, top] = positions[a.id],
          title = roleTitle(a);
        const model = inherit(a) ? "Inherit" : modelName(a);
        return `<div class="unit ${selected === a.id ? "selected" : ""}" data-id="${esc(a.id)}" style="left:${left}px;top:${top}px">
      <button class="node" data-act="agent:${esc(a.id)}" aria-pressed="${selected === a.id}" title="${esc([title, a.harness, modelName(a), a.thinking].join(" · "))}">
      ${avatar(a)}<strong>${esc(title)}</strong><small>${esc(model)}</small></button>
      ${a.multi ? "" : btn("child:" + a.id, "", "plus", "port", "Add report to " + title)}</div>`;
      })
      .join("");
  wires();
  teamAction(handMode ? "teamHand" : "teamSelect");
  paint();
}
function wires() {
  const svg = $("#world .edges");
  if (!svg) return;
  svg.innerHTML =
    '<defs><marker id="teamArrow" markerUnits="userSpaceOnUse" markerWidth="13" markerHeight="11" refX="6" refY="5.5" orient="auto"><path d="M0 0L12 5.5L0 11Z"/></marker></defs>' +
    currentTeam()
      .filter((a) => a.parent)
      .map((a) => {
        const [u, v] = positions[a.parent],
          [l, t] = positions[a.id];
        const start = u + cardW / 2,
          end = l + cardW / 2,
          top = v + cardH,
          mid = (t + top) / 2;
        const path =
          t - top > 50
            ? `M${start} ${top} V${mid} H${end} V${t - 15}`
            : `M${start} ${top} C${start} ${top + 95} ${end} ${t - 95} ${end} ${t - 15}`;
        return `<path marker-end="url(#teamArrow)" d="${path}"/>`;
      })
      .join("");
}
function fit() {
  const stage = $("#stage");
  if (!stage) return;
  graph();
  const coords = currentTeam().map((a) => positions[a.id]);
  const xs = coords.map((c) => c[0]),
    ys = coords.map((c) => c[1]);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  const w = Math.max(...xs) - left + cardW,
    h = Math.max(...ys) - top + cardH + 14;
  const narrow = stage.clientWidth < 760;
  zoom = Math.max(
    0.05,
    Math.min(
      1,
      (stage.clientWidth - (narrow ? 32 : 186)) / w,
      (stage.clientHeight - (narrow ? 170 : 128)) / h,
    ),
  );
  const rootX =
    positions[currentTeam().find((a) => !a.parent).id][0] + cardW / 2;
  const room = Math.max(
    0,
    (stage.clientWidth - w * zoom) / 2 - (narrow ? 16 : 95),
  );
  x = -(left + w / 2) * zoom;
  x += Math.max(-room, Math.min(room, -rootX * zoom - x));
  y = -(top + h / 2) * zoom - (narrow ? 5 : 26);
  transform();
}
function transform() {
  $("#world").style.transform = `translate(${x}px,${y}px) scale(${zoom})`;
  $("#pct").textContent = Math.round(zoom * 100) + "%";
  positionEditor();
}
function scaleTo(value, px = 0, py = 0) {
  const z = Math.min(2.5, Math.max(0.05, value));
  x = px + ((x - px) * z) / zoom;
  y = py + ((y - py) * z) / zoom;
  zoom = z;
  transform();
}
function storeLayout() {
  recordEdit();
  try {
    localStorage.setItem(layoutKey, JSON.stringify(positions));
  } catch {
    toast("Layout could not be saved in this browser.");
  }
}
function bindCanvas() {
  main.addEventListener("keydown", (e) => {
    if (
      e.altKey &&
      $("#inspector") &&
      ["ArrowDown", "ArrowUp"].includes(e.key)
    ) {
      e.preventDefault();
      const roles = currentTeam();
      const index = roles.findIndex((a) => a.id === selected);
      const step = e.key === "ArrowDown" ? 1 : -1;
      openEditor(roles[(index + step + roles.length) % roles.length].id);
    }
    if (e.key === "Escape" && $("#inspector") && !dialog.open) {
      e.preventDefault();
      hideRole();
    }
  });
  main.addEventListener("click", (e) => {
    if (e.target.id === "stage" && $("#inspector")) hideRole();
  });
  main.onpointerdown = (e) => {
    if (e.button !== 0 || !e.target.closest("#stage")) return;
    const unit = handMode ? null : e.target.closest(".unit");
    drag = {
      unit,
      connect: !!unit && !!e.target.closest(".port"),
      origin: unit && positions[unit.dataset.id],
      px: e.clientX,
      py: e.clientY,
      x,
      y,
    };
  };
  main.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.px,
      dy = e.clientY - drag.py;
    if (!moving && Math.hypot(dx, dy) < 4) return;
    if (!moving) {
      moving = true;
      main.setPointerCapture(e.pointerId);
    }
    if (drag.connect) {
      const [u, v] = drag.origin;
      const origin = $("#world").getBoundingClientRect();
      const tx = (e.clientX - origin.left) / zoom,
        ty = (e.clientY - origin.top) / zoom;
      wires();
      $(".edges").insertAdjacentHTML(
        "beforeend",
        '<path class="lit" stroke-dasharray="6 4" d="M' +
          (u + cardW / 2) +
          " " +
          (v + cardH) +
          " L" +
          tx +
          " " +
          ty +
          '"/>',
      );
      $(".unit.target")?.classList.remove("target");
      document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest(".unit")
        ?.classList.add("target");
      return;
    }
    if (!drag.unit) {
      x = drag.x + dx;
      y = drag.y + dy;
      transform();
      return;
    }
    const u = drag.unit,
      pt = [drag.origin[0] + dx / zoom, drag.origin[1] + dy / zoom];
    positions[u.dataset.id] = pt;
    u.style.left = pt[0] + "px";
    u.style.top = pt[1] + "px";
    u.classList.add("moving");
    wires();
    positionEditor();
  };
  function end(e) {
    if (moving && drag.connect) {
      const parent = drag.unit.dataset.id;
      const dest = document.elementFromPoint(e.clientX, e.clientY);
      const target = dest?.closest(".unit")?.dataset.id;
      moving = false;
      drag = null;
      $(".unit.target")?.classList.remove("target");
      wires();
      if (e.type != "pointerup" || !dest?.closest("#stage")) return;
      if ($(".teamConflict")) return teamAction("teamConflict");
      if (target) {
        const find = (id) => currentTeam().find((a) => a.id === id);
        for (let a = find(parent); a; a = find(a.parent)) {
          if (a.id === target)
            return toast("A reporting line cannot create a loop.");
        }
        if (!find(target)?.parent)
          return toast("The project lead must remain at the top.");
        if (!editing) editing = { team: structuredClone(stackTeam()) };
        find(target).parent = parent;
        openEditor(target);
        toast("Reporting line changed. Review changes to apply.");
      } else {
        const origin = $("#world").getBoundingClientRect();
        openEditor(null, parent, [
          (e.clientX - origin.left) / zoom - cardW / 2,
          (e.clientY - origin.top) / zoom - cardH / 2,
        ]);
      }
      return;
    }
    if (moving) {
      drag.unit?.classList.remove("moving");
      storeLayout();
    }
    moving = false;
    drag = null;
  }
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  main.onwheel = (e) => {
    if (!e.target.closest("#stage")) return;
    e.preventDefault();
    const b = $("#stage").getBoundingClientRect();
    scaleTo(
      zoom * Math.exp(-e.deltaY * 0.0015),
      e.clientX - b.left - b.width / 2,
      e.clientY - b.top - b.height / 2,
    );
  };
}
function savedTeamDrafts() {
  return projectStacks()
    .filter((row) => readTeamState(teamDraftKey(row.id), null)?.team)
    .map(({ id, name }) => ({ id, name }));
}
function teamAction(key, id) {
  switch (key) {
    case "teamMap":
    case "teamList":
      hideRole();
      view = key === "teamMap" ? "Map" : "List";
      draw();
      break;
    case "teamSelect":
    case "teamHand":
      handMode = key === "teamHand";
      $(".teamSpace").classList.toggle("panMode", handMode);
      $(".mapKit [data-act=teamSelect]").setAttribute(
        "aria-pressed",
        String(!handMode),
      );
      $(".mapKit [data-act=teamHand]").setAttribute(
        "aria-pressed",
        String(handMode),
      );
      break;
    case "teamSlot":
      $("#roleSlot").hidden = !$("#roleSlot").hidden;
      positionEditor();
      break;
    case "teamClose":
      hideRole();
      break;
    case "teamExpand":
      $("#inspector").classList.toggle("expanded");
      $("#editor textarea").focus();
      positionEditor();
      break;
    case "teamConflict": {
      const saved = readTeamState(teamDraftKey(), null);
      if (!saved) return draw();
      modal(
        "Earlier draft",
        "<p>The saved team has changed. Copy any edits you need before discarding this earlier draft. Current team files are unchanged.</p>" +
          roleDiff(saved.base, saved.team),
        "Discard earlier draft",
        () => {
          discardTeam();
          dialog.close();
          draw();
        },
      );
      break;
    }
    case "teamReview":
      return reviewTeam();
    case "teamDiscard":
      if (!hasTeamDraft()) return closeEditor();
      modal(
        "Discard team edits?",
        "All unsaved role changes in this stack will be removed. Your layout will be kept.",
        "Discard edits",
        () => {
          dialog.close();
          discardTeam();
          draw();
        },
      );
      break;
  }
}
function roleDiff(before, after) {
  const fields = {
    name: "Role",
    parent: "Reports to",
    harness: "Harness",
    model: "Model",
    thinking: "Thinking",
    multi: "Multi-agent slot",
    limit: "Worker limit",
    prompt: "Instructions",
  };
  function value(a, k, list) {
    if (!a) return "";
    if (k === "parent")
      return a.parent
        ? list.find((t) => t.id === a.parent)?.name
        : "Project owner";
    if (k === "multi") return a.multi ? "Yes" : "No";
    return a[k] ?? "—";
  }
  return changedRoles(before, after)
    .map(([a, b]) => {
      const label = !a ? "Added" : !b ? "Removed" : "Edited";
      return (
        `<details class="teamDiff" open><summary>${label} · ${esc((b || a).name || "New role")}</summary>` +
        Object.keys(fields)
          .filter((k) => !a || !b || a[k] !== b[k])
          .map(
            (k) =>
              `<div><strong>${fields[k]}</strong>${a ? `<del>− ${esc(value(a, k, before))}</del>` : ""}${b ? `<ins>+ ${esc(value(b, k, after))}</ins>` : ""}</div>`,
          )
          .join("") +
        "</details>"
      );
    })
    .join("");
}
async function reviewTeam() {
  if (!hasTeamDraft()) return;
  const invalid = editing.team.find(
    (a) =>
      ![a.name, a.prompt, a.model, a.harness].every((v) => v?.trim()) ||
      (a.limit != null && (!Number.isSafeInteger(a.limit) || a.limit < 1)),
  );
  if (invalid) {
    openEditor(invalid.id);
    $("#editor .issue").textContent =
      "Complete this role and check the worker limit before review.";
    $("#editor :invalid")?.focus();
    return;
  }
  const request = {
    op: "edit",
    key: shownStack().id,
    team: structuredClone(editing.team),
    rev: s.rev,
  };
  const structure = (team) =>
    team.map(({ id, name, parent, multi, limit }) => [
      id,
      name,
      parent,
      multi,
      limit,
    ]);
  if (
    isActive() &&
    !sameTeamData(structure(stackTeam()), structure(request.team))
  )
    return activateStack(shownStack(), request);
  const draft = editing;
  const button = $("#teamEdits .primary");
  button.disabled = true;
  try {
    const preview = await api("stackPreview", request);
    if (
      editing !== draft ||
      !sameTeamData(request.team, draft.team) ||
      dialog.open
    )
      return toast("Team changed. Review again.");
    const files = Object.entries(preview.changes);
    modal(
      "Review team changes",
      `<p>${esc(shownStack().name)} · ${isActive() ? (files.length ? "Saving updates the project files shown below." : "No file text changed.") : "Inactive stack. Project files will stay unchanged."}</p>` +
        preview.warnings.map((w) => `<p class="warn">${esc(w)}</p>`).join("") +
        roleDiff(stackTeam(), request.team) +
        files
          .map(
            ([file, patch]) =>
              `<details><summary>${esc(file)}</summary>${diff(patch)}</details>`,
          )
          .join(""),
      isActive() ? "Save team" : "Save inactive stack",
      async () => {
        const state = await api("stack", {
          ...request,
          preview: preview.changes,
        });
        storeLayout();
        discardTeam();
        apply(state);
        toast(
          isActive()
            ? "Active team saved"
            : "Inactive stack saved · Project files unchanged",
        );
      },
    );
  } finally {
    button.disabled = false;
  }
}
function discardTeam() {
  clearTimeline();
  try {
    localStorage.removeItem(teamDraftKey());
  } catch {
    toast("Unable to clear the browser draft.");
  }
  closeEditor();
}
function closeEditor() {
  editing = null;
  hideRole();
  if ($("#teamEdits")) $("#teamEdits").innerHTML = "";
}
function hideRole() {
  const id = selected;
  selected = null;
  roleSize.disconnect();
  $("#inspector")?.remove();
  if (!hasTeamDraft()) editing = null;
  if (!$(".teamSpace")) return;
  graph();
  if (id)
    Array.from(main.querySelectorAll("[data-act]"))
      .find((el) => el.dataset.act === "agent:" + id)
      ?.focus({ preventScroll: true });
}
const roleSize = new ResizeObserver(() => positionEditor());
function positionEditor() {
  const panel = $("#inspector"),
    node = $(".teamSpace .unit.selected"),
    space = $(".teamSpace");
  if (!panel || !space) return;
  const b = space.getBoundingClientRect();
  const anchor = node?.getBoundingClientRect();
  if (!anchor || b.width < 740 || panel.classList.contains("expanded")) {
    panel.removeAttribute("data-side");
    panel.style.left = panel.style.top = panel.style.bottom = "";
    return;
  }
  panel.style.bottom = "auto";
  const width = panel.offsetWidth,
    height = panel.offsetHeight;
  const center = anchor.top - b.top + anchor.height / 2;
  const right = anchor.right - b.left + 24,
    left = anchor.left - b.left - width - 24;
  const flip = right + width > b.width - 12 && left >= 12;
  const px = Math.min(b.width - width - 12, Math.max(12, flip ? left : right));
  const py = Math.max(12, Math.min(b.height - height - 82, center - 118));
  panel.style.left = px + "px";
  panel.style.top = py + "px";
  if ((flip || px === right) && center > py + 16 && center < py + height - 16)
    panel.dataset.side = flip ? "left" : "right";
  else panel.removeAttribute("data-side");
  panel.style.setProperty("--tip", center - py + "px");
}
function openEditor(id, parent, drop) {
  if ($(".teamConflict")) return teamAction("teamConflict");
  if (!editing) editing = { team: structuredClone(stackTeam()) };
  const team = editing.team,
    root = team.find((t) => !t.parent);
  if (!id) {
    id = crypto.randomUUID();
    parent = parent || root.id;
    let [left, top] = positions[parent];
    top += rowH;
    let offset = 0;
    const anchor = left;
    while (
      team.some(
        (t) =>
          Math.abs(positions[t.id][0] - left) < cardW + 24 &&
          Math.abs(positions[t.id][1] - top) < cardH + 30,
      )
    ) {
      offset++;
      left =
        anchor + Math.ceil(offset / 2) * (cardW + 36) * (offset % 2 ? 1 : -1);
    }
    positions[id] = drop || [left, top];
    team.push({
      name: "",
      parent,
      id,
      prompt: "",
      color: team.length % 7,
      model: "Inherit",
      harness: "Inherit",
      thinking: "Inherit",
    });
    storeLayout();
  }
  selected = id;
  const a = team.find((t) => t.id === id),
    isNew = !stackTeam().some((t) => t.id === id);
  const invalid = new Set([id]);
  for (let i = 0; i < team.length; i++)
    team.forEach((t) => {
      if (invalid.has(t.parent)) invalid.add(t.id);
    });
  let panel = $("#inspector");
  if (!panel) {
    panel = document.createElement("aside");
    panel.id = "inspector";
    panel.setAttribute("aria-label", "Edit role");
    $(".teamSpace").append(panel);
    roleSize.observe(panel);
  }
  panel.classList.remove("expanded");
  panel.innerHTML = `<form id="editor">
    <div class="roleHeading"><label class="roleJump" title="Switch role · Alt + ↑ or ↓">${avatar(a)}
      <select aria-label="Switch role" aria-keyshortcuts="Alt+ArrowDown Alt+ArrowUp">${team.map((t) => `<option value="${esc(t.id)}" ${t.id === id ? "selected" : ""}>${esc(roleTitle(t))}</option>`).join("")}</select></label>
      <input required name="name" aria-label="Role name" maxlength="240" value="${esc(a.name)}" placeholder="Role name">${btn("teamClose", "", "x", "flat", "Close editor and keep draft")}</div>
    ${
      a.parent
        ? select(
            "parent",
            "Reports to",
            team
              .filter((t) => !t.multi && !invalid.has(t.id))
              .map((t) => [t.id, t.name || "New role"]),
            a.parent,
          )
        : ""
    }
    <div id="setup"></div>
    <div class="rolePrompt"><label for="roleNotes">Instructions</label>${btn("teamExpand", "", "expand", "flat", "Toggle expanded instructions")}</div>
    <textarea id="roleNotes" name="prompt" rows="1" required placeholder="Describe responsibilities…">${esc(a.prompt)}</textarea>
    <div class="roleTools">${btn("child:" + id, "Add report", "plus", "flat")}${slotControls(a, team) ? btn("teamSlot", "", "settings-2", "flat", "Worker type and capacity") : ""}
    ${a.parent ? btn("dropNode", "", "trash-2", "flat", "Remove role") : ""}</div>
    <div id="roleSlot" ${a.multi ? "" : "hidden"}>${slotControls(a, team)}</div>
    ${btn("enhance", "Improve with AI", "sparkles", "ask", "Send this role, notes and reporting relationships to Codex")}
    <div id="suggestion" role="status"></div><div class="issue" role="alert"></div></form>`;
  const form = $("#editor");
  form.querySelector(".roleJump select").onchange = (e) =>
    openEditor(e.target.value);
  function setup() {
    $("#setup").innerHTML = modelControls(a);
  }
  function refresh(input) {
    form.querySelector("[data-act^='child:']").hidden = !!a.multi;
    updateTeam(input);
    positionEditor();
  }
  setup();
  form.oninput = (e) => {
    const k = e.target.name;
    if (k === "slotType") {
      a.multi = e.target.value === "multi";
      if (!a.multi && !stackTeam().find((t) => t.id === id)?.multi)
        delete a.multi;
      $("#capacity").hidden = !a.multi;
      if (!a.multi) {
        delete a.limit;
        form.elements.limit.value = "";
      }
      refresh();
      return;
    }
    if (k === "limit") {
      if (e.target.value) a.limit = Number(e.target.value);
      else delete a.limit;
      refresh();
      return;
    }
    if (
      ["name", "prompt", "parent", "model", "harness", "thinking"].includes(k)
    ) {
      a[k] = e.target.value;
      refresh(e.target);
    }
  };
  form.onchange = (e) => {
    const k = e.target.name,
      v = e.target.value;
    if (!changeModel(a, k, v)) return;
    setup();
    refresh();
    form.elements[k]?.focus();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    reviewTeam().catch((err) => toast(err.message));
  };
  refresh();
  if (isNew && !a.name && $("#stage")) {
    const node = $(".unit.selected").getBoundingClientRect(),
      stage = $("#stage").getBoundingClientRect();
    if (
      node.bottom > stage.bottom - 80 ||
      node.top < stage.top ||
      node.left < stage.left ||
      node.right > stage.right
    ) {
      x += stage.left + stage.width / 2 - node.left - node.width / 2;
      y += stage.top + stage.height / 2 - node.top - node.height / 2;
      transform();
    }
  }
  form.scrollTop = 0;
  showSuggestion(a);
  positionEditor();
  form.elements.name.focus({ preventScroll: true });
}
const suggestions = new WeakMap();
function showSuggestion(a) {
  if (!editing || currentTeam().find((t) => t.id === selected) !== a) return;
  const form = $("#editor"),
    out = $("#suggestion"),
    button = form.querySelector("[data-act=enhance]");
  const suggestion = suggestions.get(a);
  button.disabled = !!suggestion?.busy;
  if (!suggestion) {
    out.innerHTML = "";
    return;
  }
  if (suggestion.busy || suggestion.error) {
    out.textContent = suggestion.error || "Drafting role instructions…";
    return;
  }
  const dismiss = () => {
    suggestions.delete(a);
    showSuggestion(a);
  };
  if (suggestion.original !== undefined) {
    out.innerHTML = btn("undoPrompt", "Restore original");
    out.firstChild.onclick = () => {
      a.prompt = form.elements.prompt.value = suggestion.original;
      dismiss();
      updateTeam();
    };
    return;
  }
  out.innerHTML =
    "<article><strong>AI proposal · No changes applied</strong>" +
    markdown(suggestion.answer) +
    "</article>" +
    btn("usePrompt", "Apply to draft", "check", "primary") +
    btn("ignorePrompt", "Dismiss");
  out.querySelector("[data-act=usePrompt]").onclick = () => {
    suggestion.original = a.prompt;
    a.prompt = form.elements.prompt.value = suggestion.answer;
    showSuggestion(a);
    updateTeam();
    form.elements.prompt.focus();
  };
  out.querySelector("[data-act=ignorePrompt]").onclick = dismiss;
}
async function improve() {
  const team = currentTeam(),
    a = team.find((t) => t.id === selected);
  if (!a.name.trim() || !a.prompt.trim()) {
    $(".issue").textContent = "Enter a role name and a few notes first.";
    return;
  }
  $(".issue").textContent = "";
  suggestions.set(a, { busy: true });
  showSuggestion(a);
  try {
    const response = await api("role", {
      role: {
        name: a.name,
        notes: a.prompt,
        allocation: a.multi ? slotLabel(a) : "Single agent",
        reportsTo: team.find((t) => t.id === a.parent)?.name || "Project owner",
        directReports: team.filter((t) => t.parent === a.id).map((t) => t.name),
      },
    });
    suggestions.set(a, response);
  } catch (e) {
    suggestions.set(a, { error: e.message });
  }
  showSuggestion(a);
  if (selected === a.id) $("#suggestion")?.scrollIntoView({ block: "nearest" });
}

function modelControls(a) {
  const names = Object.keys(models);
  const custom = !inherit(a) && !names.includes(a.harness);
  const options = models[a.harness] || [];
  const match = options.find((m) => m.id === a.model);
  const manual = !match && a.model !== "Default";
  const levels = [...(match?.levels || [])];
  if (
    a.thinking &&
    a.thinking !== "Default" &&
    !levels.some((o) => o[0] === a.thinking) &&
    !inherit(a)
  )
    levels.push([a.thinking, a.thinking]);
  return (
    select(
      "provider",
      inherit(a) ? "Model" : "Harness",
      [
        ["Inherit", "Inherit"],
        ...names.map((n) => [n, n]),
        ["manual", "Enter manually…"],
      ],
      custom ? "manual" : a.harness,
    ) +
    (inherit(a)
      ? ""
      : (custom ? field("harness", "Custom harness", a.harness) : "") +
        select(
          "choice",
          "Model",
          [
            ["Default", "Harness default"],
            ...options.map((m) => [m.id, m.label]),
            ["manual", "Enter manually…"],
          ],
          manual ? "manual" : a.model,
        ) +
        (manual ? field("model", "Custom model ID", a.model) : "") +
        select(
          "thinking",
          "Thinking",
          [["Default", "Harness default"], ...levels],
          a.thinking || "Default",
        ) +
        (!a.parent
          ? "<p>Launch preference only. An active chat keeps its settings.</p>"
          : ""))
  );
}

function changeModel(a, k, v) {
  if (k === "provider") {
    a.harness = v === "manual" ? "" : v;
    a.model = v === "Inherit" ? "Inherit" : v === "manual" ? "" : "Default";
    a.thinking = inherit(a) ? "Inherit" : "Default";
  } else if (k === "choice") {
    a.model = v === "manual" ? "" : v;
    a.thinking = "Default";
  } else return false;
  return true;
}
