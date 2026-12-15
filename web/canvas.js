// Coordinates are local presentation state. Reporting lines are project data.
let positions = {},
  editing = null,
  selected = null,
  models = {},
  layoutKey = "",
  moving = false;
const currentTeam = () => editing?.team || stackTeam();
const inherit = (a) => a.harness === "Inherit";
function modelName(a) {
  if (inherit(a)) return a.parent ? "Parent chat" : "Active chat";
  return models[a.harness]?.find((m) => m.id === a.model)?.label || a.model;
}
function arrange() {
  let col = 0;
  function place(a, d) {
    const kids = currentTeam()
      .filter((b) => b.parent === a.id)
      .map((b) => place(b, d + 1));
    const left = kids.length ? (kids[0] + kids.at(-1)) / 2 : col++ * 326;
    positions[a.id] = [left, d * 194];
    return left;
  }
  place(
    currentTeam().find((a) => !a.parent),
    0,
  );
}
function graph() {
  const world = $("#world");
  if (!world) return;
  const team = currentTeam();
  const scopedKey =
    "swarm-map-" +
    s.id +
    (shownStack().id === "main" ? "" : "-" + shownStack().id);
  if (layoutKey !== scopedKey) {
    layoutKey = scopedKey;
    positions = JSON.parse(localStorage.getItem(layoutKey) || "{}");
  }
  if (team.some((a) => !positions[a.id])) arrange();
  world.innerHTML =
    '<svg class="edges" width="1" height="1"></svg>' +
    team
      .map((a) => {
        const [left, top] = positions[a.id],
          n = team.filter((t) => t.parent === a.id).length;
        return `<div class="unit ${selected === a.id ? "selected" : ""}" data-id="${esc(a.id)}" style="left:${left}px;top:${top}px"><button data-act="agent:${esc(a.id)}" class="node ${a.multi ? "multi" : ""} ${a.parent ? "child" : "root"}"><div class="nodeHead">${avatar(a)}<div><strong>${esc(a.name || "New agent")}</strong><small>${a.multi ? slotLabel(a) : n ? n + " direct report" + (n > 1 ? "s" : "") : a.parent ? "Worker" : "Project lead"}</small></div>${icon("ellipsis")}</div><div class="meta" title="${esc([a.harness, modelName(a), a.thinking || "Default"].join(" · "))}">${inherit(a) ? icon("corner-down-right") : provider(a)}<span>${esc(a.harness)}</span><em>${esc(modelName(a))}</em></div></button>${a.multi ? "" : btn("child:" + a.id, "", "plus", "port", "Add worker under " + (a.name || "new agent"))}</div>`;
      })
      .join("");
  wires();
  paint();
}
function wires() {
  const svg = $(".edges");
  if (!svg) return;
  svg.innerHTML = currentTeam()
    .filter((a) => a.parent)
    .map((a) => {
      const [u, v] = positions[a.parent],
        [l, t] = positions[a.id];
      const start = u + 137,
        end = l + 137,
        top = v + 108,
        mid = (t + top) / 2,
        dir = Math.sign(end - start),
        r = Math.min(14, Math.abs(end - start) / 2);
      const d =
        t - top > 46
          ? `M${start} ${top} V${mid - r} Q${start} ${mid} ${start + dir * r} ${mid} H${end - dir * r} Q${end} ${mid} ${end} ${mid + r} V${t}`
          : `M${start} ${top} C${start} ${top + 95} ${end} ${t - 95} ${end} ${t}`;
      return (
        '<path class="' +
        (a.id === selected || a.parent === selected ? "lit" : "") +
        '" d="' +
        d +
        '"/>'
      );
    })
    .join("");
}
function fit() {
  const stage = $("#stage");
  if (!stage) return;
  graph();
  const coords = currentTeam().map((a) => positions[a.id]),
    xs = coords.map((c) => c[0]),
    ys = coords.map((c) => c[1]);
  const left = Math.min(...xs),
    top = Math.min(...ys),
    w = Math.max(...xs) - left + 274,
    h = Math.max(...ys) - top + 121;
  zoom = Math.max(
    0.05,
    Math.min(1, (stage.clientWidth - 48) / w, (stage.clientHeight - 32) / h),
  );
  x = -(left + w / 2) * zoom;
  y = -(top + h / 2) * zoom;
  transform();
}
function transform() {
  $("#world").style.transform =
    "translate(" + x + "px," + y + "px) scale(" + zoom + ")";
  $("#pct").textContent = Math.round(zoom * 100) + "%";
}
function scaleTo(value, px = 0, py = 0) {
  const z = Math.min(2.5, Math.max(0.05, value));
  x = px + ((x - px) * z) / zoom;
  y = py + ((y - py) * z) / zoom;
  zoom = z;
  transform();
}
function storeLayout() {
  localStorage.setItem(layoutKey, JSON.stringify(positions));
}
function bindCanvas() {
  main.onpointerdown = (e) => {
    if (e.button !== 0 || !e.target.closest("#stage")) return;
    const unit = e.target.closest(".unit");
    drag = {
      unit,
      connect: !!e.target.closest(".port"),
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
          (u + 137) +
          " " +
          (v + 108) +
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
        toast("Reporting line changed. Save team to apply.");
      } else {
        const origin = $("#world").getBoundingClientRect();
        openEditor(null, parent, [
          (e.clientX - origin.left) / zoom - 137,
          (e.clientY - origin.top) / zoom - 54,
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
function closeEditor() {
  editing = null;
  selected = null;
  $("#inspector")?.remove();
  main.classList.remove("editing");
  if ($("#stage")) {
    $(".tools>span").textContent = roleCount(stackTeam());
    fit();
  }
}
function openEditor(id, parent, drop) {
  const wasOpen = !!$("#inspector");
  if (!editing) editing = { team: structuredClone(stackTeam()) };
  const team = editing.team,
    root = team.find((t) => !t.parent);
  if (view !== "Map") {
    view = "Map";
    draw();
  }
  if (!id) {
    id = crypto.randomUUID();
    parent = parent || root.id;
    let [left, top] = positions[parent];
    top += 194;
    let offset = 0;
    const anchor = left;
    while (
      team.some(
        (t) =>
          Math.abs(positions[t.id][0] - left) < 300 &&
          Math.abs(positions[t.id][1] - top) < 150,
      )
    ) {
      offset++;
      left = anchor + Math.ceil(offset / 2) * 326 * (offset % 2 ? 1 : -1);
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
  }
  selected = id;
  const a = team.find((t) => t.id === id),
    isNew = !stackTeam().some((t) => t.id === id);
  const invalid = new Set([id]);
  for (let i = 0; i < team.length; i++)
    team.forEach((t) => {
      if (invalid.has(t.parent)) invalid.add(t.id);
    });
  main.classList.add("editing");
  if (!$("#inspector"))
    main.insertAdjacentHTML("beforeend", '<aside id="inspector"></aside>');
  $(".tools>span").textContent = roleCount(team);
  const panel = $("#inspector");
  panel.innerHTML = `<div class="heading">${avatar(a)}<h2>${isNew ? "New agent" : "Edit agent"}</h2><div class="spacer"></div>${btn("dismiss", "", "x", "flat", "Close editor")}</div>
 <form id="editor">${field("name", "Role name", a.name)}${
   a.parent
     ? select(
         "parent",
         "Reports to",
         team
           .filter((t) => !t.multi && !invalid.has(t.id))
           .map((t) => [t.id, t.name || "New agent"]),
         a.parent,
       )
     : ""
 }
 ${slotControls(a, team)}<div id="setup"></div>
 <div class="promptTitle">Default instructions ${btn("enhance", "Improve with AI", "sparkles", "ask")}</div>
 <textarea name="prompt" aria-label="Default instructions" required placeholder="Describe responsibilities, tools and standards…">${esc(a.prompt)}</textarea>
 <div id="suggestion"></div><p>Improve sends the role, notes and reporting relationships to Codex.</p>
 <div class="issue" role="alert"></div><div class="actions">${a.parent ? btn("dropNode", "Remove", "trash-2", "danger") : ""}<div class="spacer"></div><button class="primary">${isActive() ? "Save team" : "Save inactive stack"}</button></div></form>`;
  const form = $("#editor");
  function setup() {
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
    $("#setup").innerHTML =
      select(
        "provider",
        "Harness",
        [
          [
            "Inherit",
            a.parent ? "Inherit from parent chat" : "Inherit from active chat",
          ],
          ...names.map((n) => [n, n]),
          ["manual", "Enter manually…"],
        ],
        custom ? "manual" : a.harness,
      ) +
      (inherit(a)
        ? '<p class="hint">Uses the ' +
          (a.parent ? "parent" : "active") +
          " chat’s harness, model and thinking level. No model switch.</p>"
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
            "Thinking level",
            [["Default", "Harness default"], ...levels],
            a.thinking || "Default",
          ) +
          '<p class="hint">' +
          (a.parent
            ? "Preferred when assigning work."
            : "Launch preference only. An active chat keeps its settings.") +
          "</p>");
  }
  setup();
  form.oninput = (e) => {
    const k = e.target.name;
    if (k === "slotType") {
      a.multi = e.target.value === "multi";
      $("#capacity").hidden = !a.multi;
      if (!a.multi) {
        delete a.limit;
        form.elements.limit.value = "";
      }
      graph();
      return;
    }
    if (k === "limit") {
      if (e.target.value) a.limit = Number(e.target.value);
      else delete a.limit;
      graph();
      return;
    }
    if (
      ["name", "prompt", "parent", "model", "harness", "thinking"].includes(k)
    ) {
      a[k] = e.target.value;
      if (k !== "prompt") graph();
    }
  };
  form.onchange = (e) => {
    const k = e.target.name,
      v = e.target.value;
    if (k === "provider") {
      a.harness = v === "manual" ? "" : v;
      a.model = v === "Inherit" ? "Inherit" : v === "manual" ? "" : "Default";
      a.thinking = inherit(a) ? "Inherit" : "Default";
    } else if (k === "choice") {
      a.model = v === "manual" ? "" : v;
      a.thinking = "Default";
    } else return;
    setup();
    graph();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const invalid = team.find(
      (t) => ![t.name, t.prompt, t.model, t.harness].every((v) => v.trim()),
    );
    if (invalid) {
      openEditor(invalid.id);
      $(".issue").textContent = "Complete this agent before saving the team.";
      return;
    }
    const submit = e.submitter;
    submit.disabled = true;
    main.inert = true;
    try {
      const state = await api("stack", {
        op: "edit",
        key: shownStack().id,
        team: editing.team,
      });
      storeLayout();
      closeEditor();
      apply(state);
      toast(
        isActive()
          ? "Active team saved"
          : "Inactive stack saved · Project files unchanged",
      );
    } catch (err) {
      form.querySelector(".issue").textContent = err.message;
    } finally {
      submit.disabled = false;
      main.inert = false;
    }
  };
  if (!wasOpen || isNew) fit();
  else graph();
  panel.scrollTop = 0;
  showSuggestion(a);
  if (isNew && !a.name) form.elements.name.focus();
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
    };
    return;
  }
  out.innerHTML =
    "<article>" +
    markdown(suggestion.answer) +
    "</article>" +
    btn("usePrompt", "Use draft", "check", "primary") +
    btn("ignorePrompt", "Dismiss");
  out.querySelector("[data-act=usePrompt]").onclick = () => {
    suggestion.original = a.prompt;
    a.prompt = form.elements.prompt.value = suggestion.answer;
    showSuggestion(a);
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
