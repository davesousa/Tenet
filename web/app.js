const $ = (q) => document.querySelector(q),
  main = $("main"),
  dialog = $("dialog");
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (n) => '<i data-lucide="' + n + '"></i>';
const btn = (action, label, ic = "", cls = "", title = "") =>
  `<button type="button" class="${cls}" data-act="${esc(action)}" title="${esc(title || label)}" aria-label="${esc(title || label)}">${ic ? icon(ic) : ""}${esc(label)}</button>`;
const paint = () => lucide.createIcons({ attrs: { "stroke-width": 1.75 } });
let s,
  page = "Team",
  view = innerWidth < 640 ? "List" : "Map",
  zoom = 1,
  x = 0,
  y = 0,
  timer,
  drag,
  pendingRequest = false;
const colors = [
  "#b499ff",
  "#fb91c1",
  "#73b9ff",
  "#ffbd6e",
  "#ed98e2",
  "#70dfcc",
  "#a1de83",
];
const faces = [
  [
    "....#...#....",
    "....#####....",
    "..#########..",
    ".###########.",
    "###.......###",
    "###.#...#.###",
    ".##.......##.",
    "..#########..",
    "...##...##...",
  ],
  [
    "..#.......#..",
    "...#.....#...",
    "..#########..",
    ".###########.",
    "###..###..###",
    "###..###..###",
    "#############",
    "#.#########.#",
    "...##...##...",
  ],
  [
    ".....###.....",
    "......#......",
    "..#########..",
    "..#########..",
    "###.......###",
    "###.##.##.###",
    "###.......###",
    "..#########..",
    "....#####....",
  ],
  [
    "......#......",
    ".....###.....",
    "...#######...",
    "..#########..",
    ".##..###..##.",
    "###..###..###",
    "#############",
    "..##.###.##..",
    ".##...#...##.",
  ],
  [
    ".#.........#.",
    ".###.....###.",
    ".###########.",
    ".###########.",
    ".##..###..##.",
    ".##..###..##.",
    "..####.####..",
    "...#######...",
    "..##.....##..",
  ],
  [
    "...##...##...",
    "..#########..",
    ".###########.",
    "###.......###",
    "###.#...#.###",
    "###.......###",
    ".###########.",
    "..##.###.##..",
    "..##.....##..",
  ],
  [
    ".....###.....",
    "...#######...",
    "..#########..",
    ".###########.",
    ".##..###..##.",
    ".##..###..##.",
    ".###########.",
    "..#.#.#.#.#..",
    ".#..#...#..#.",
  ],
];
function avatar(a) {
  let d = "";
  faces[a.color].forEach((row, j) =>
    [...row].forEach((v, i) => {
      if (v == "#") d += "M" + i + " " + j + "h1v1h-1Z";
    }),
  );
  return `<span class="avatar" style="--color:${colors[a.color]}"><svg viewBox="0 0 13 9" fill="currentColor"><path d="${d}"/></svg></span>`;
}
function toast(t) {
  clearTimeout(timer);
  $("#toast").textContent = t;
  $("#toast").className = "show";
  timer = setTimeout(() => ($("#toast").className = ""), 4200);
}
async function api(action, data = {}) {
  const res = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action,
      id: s?.id || localStorage.project,
      rev: s?.rev,
      ...data,
    }),
  });
  const body = await res.json();
  if (body.error) throw Error(body.error);
  return body;
}
function apply(state) {
  if (s?.id !== state.id || s?.p.process !== state.p.process) resetFlow();
  if (s?.id !== state.id) viewedStack = null;
  const initial = !s;
  s = state;
  localStorage.project = s.id;
  dialog.close();
  draw();
  if (
    initial &&
    sessionStorage.resumeOnReload &&
    localStorage.getItem(draftKey)
  )
    resumeWizard();
}
const managedFiles = [
  "AGENTS.md",
  "HANDOFF.md",
  "docs/PROCESS.md",
  "docs/RULES.md",
  "docs/TEAM.md",
  "docs/PRD.md",
];
const pages = {
  Team: "network",
  Rules: "shield-check",
  Process: "workflow",
  Documents: "files",
  Changes: "git-pull-request",
  Activity: "history",
};
function draw() {
  const count = Object.keys(s.pending).length;
  $("header").innerHTML =
    `<div class="brand"><img width="32" height="32" src="/mark.svg" alt="">Tenet</div><span class="bar"></span><button data-act="projects" class="selector"><span class="projectIcon">${icon("layers-3")}</span><strong>${esc(s.p.name)}</strong>${icon("chevrons-up-down")}</button><div class="spacer"></div>${btn("refresh", "Saved locally", "hard-drive", "flat status", "Scan project files")}${btn("ask", "Ask Codex", "sparkles", "ask", "Ask Codex · GPT-6.3 Astra · High")}${btn("handoff", "Handoff", "arrow-up-right", "handoff")}`;
  $("nav").innerHTML =
    Object.entries(pages)
      .map(
        ([k, ic]) =>
          `<button class="${page == k ? "active" : ""}" data-act="page:${k}">${icon(ic)}${k}${k == "Changes" && count ? "<b>" + count + "</b>" : ""}</button>`,
      )
      .join("") +
    '<div class="spacer"></div>' +
    btn("folder", "Project folder", "folder", "flat");
  if (page === "Process") return renderProcess();
  main.className = page == "Team" && view == "Map" ? "canvas" : "";
  main.innerHTML = page == "Team" ? team() : section();
  if ($("#world")) fit();
  paint();
}
function team() {
  return (
    stackBar() +
    `<div class="tools"><div class="seg">${btn("map", "Map", "network", view == "Map" ? "chosen" : "")}${btn("list", "List", "list", view == "List" ? "chosen" : "")}</div><span>${roleCount(stackTeam())}</span><div class="spacer"></div>${btn("add", "Add agent", "plus", "primary")}</div>` +
    (view == "Map"
      ? `<div id="stage"><div id="world"></div></div><div class="bottom"><div class="seg">${btn("minus", "", "minus", "", "Zoom out")}<button data-act="reset" id="pct"></button>${btn("plus", "", "plus", "", "Zoom in")}<span class="bar"></span>${btn("fit", "", "maximize", "", "Fit team") + btn("arrange", "", "network", "", "Auto-arrange team")}</div>${btn("help", "", "circle-help", "help", "Map controls")}</div>`
      : `<div class="sheet">${stackTeam()
          .map(
            (a) =>
              `<button class="row" data-act="agent:${a.id}">${avatar(a)}<strong>${esc(a.name)}${a.multi ? " · " + slotLabel(a) : ""}</strong><span>${esc(stackTeam().find((t) => t.id == a.parent)?.name || "Project owner")}</span><span>${esc(a.harness)} · ${esc(modelName(a))}</span>${icon("chevron-right")}</button>`,
          )
          .join("")}</div>`)
  );
}
function provider(a) {
  if (a.harness.includes("Claude"))
    return (
      '<svg width="16" height="16" viewBox="-10 -10 20 20" stroke="#f39671" stroke-width="2">' +
      Array.from(
        { length: 12 },
        (_, i) => '<path transform="rotate(' + i * 30 + ')" d="M0 0L1 -9"/>',
      ).join("") +
      "</svg>"
    );
  if (a.harness.includes("Gemini"))
    return '<svg width="16" height="16" viewBox="0 0 16 16"><path fill="#80b8ff" d="M8 0Q8 8 16 8Q8 8 8 16Q8 8 0 8Q8 8 8 0"/></svg>';
  return icon("terminal-square");
}
function block(title, body, actions = "") {
  return (
    '<div class="sheet"><div class="heading"><h1>' +
    title +
    '</h1><div class="spacer"></div>' +
    actions +
    "</div>" +
    body +
    "</div>"
  );
}
const diff = (t) =>
  "<pre>" +
  t
    .split("\n")
    .map(
      (l) =>
        '<span class="' +
        (l.startsWith("+") ? "green" : l.startsWith("-") ? "red" : "") +
        '">' +
        esc(l) +
        "</span>",
    )
    .join("\n") +
  "</pre>";
function section() {
  const files = Object.keys(s.pending);
  const notice = files.length
    ? btn(
        "page:Changes",
        files.length +
          " external file change" +
          (files.length == 1 ? "" : "s") +
          " to review",
        "git-pull-request",
        "notice",
      )
    : "";
  if (page == "Rules")
    return block(
      "Rules",
      notice +
        s.p.rules
          .map(
            (r, i) =>
              `<button class="entry" data-act="rule:${i}"><small>${esc(r.scope)}</small><h3>${esc(r.text)}</h3><span>${esc(r.why)}</span></button>`,
          )
          .join(""),
      btn("audit", "Audit rules", "scan-search") +
        btn("rule:new", "Add rule", "plus", "primary"),
    );
  if (page == "Documents")
    return block(
      "Documents",
      notice +
        (s.archive
          ? "<details><summary>Archived originals · " +
            Object.keys(s.archive).length +
            "</summary><p>Historical snapshots in .agentswarm-archive/originals are excluded from active scans and AI reviews.</p><pre>" +
            esc(Object.keys(s.archive).join("\n")) +
            "</pre></details>"
          : "") +
        Object.keys(s.docs)
          .map(
            (f, i) =>
              `<button class="row" data-act="doc:${i}">${icon("file-text")}<strong>${esc(f)}</strong><small>${managedFiles.includes(f) ? "Managed" : "Reference"}</small>${icon("chevron-right")}</button>`,
          )
          .join(""),
    );
  if (page == "Activity")
    return block(
      "Activity",
      "<details><summary>Document versions · " +
        s.versions.length +
        "</summary><p>Compare and restore managed documents. Earlier activity predating snapshots is read-only.</p>" +
        s.versions
          .map((v) =>
            btn(
              "version:" + v,
              "Version " + v + " · " + s.history[s.rev - v].title,
              "history",
              "project",
            ),
          )
          .join("") +
        "</details>" +
        s.history
          .map(
            (h) =>
              `<details><summary>${esc(h.title)}<small> · ${new Date(h.time).toLocaleString()}</small></summary>${
                Array.isArray(h.changes)
                  ? esc(h.changes.join(", "))
                  : Object.entries(h.changes)
                      .map(([f, d]) => esc(f) + diff(d))
                      .join("")
              }</details>`,
          )
          .join(""),
    );
  return block(
    "Changes",
    files
      .map((f, i) => {
        const canAccept = !["AGENTS.md", "docs/TEAM.md", "HANDOFF.md"].includes(
          f,
        );
        return `<article><h3>${esc(f)}</h3><p>${s.sample && f === "docs/RULES.md" && s.pending[f] === s.history.at(-2)?.changes?.[f] ? "Sample edit · Practice reviewing this rule" : "External edit · Author unknown"}</p>${/^[+][^+].*\b(always|never|must|every)\b/im.test(s.pending[f]) ? '<p class="warn">Possible scope expansion. Check whether this applies to every task.</p>' : ""}${diff(s.pending[f])}<div class="actions">${btn("ask:" + i, "Ask Codex", "sparkles")}${f in s.docs ? btn("restore:" + i, "Restore file") : ""}${f === "docs/RULES.md" ? btn("revise", "Edit before accepting") : ""}${canAccept ? btn("accept:" + i, "Accept change", "check", "primary") : ""}</div></article>`;
      })
      .join("") || "<article>No outside changes detected.</article>",
    btn("refresh", "Scan now", "refresh-cw"),
  );
}
function modal(title, body, ok, submit, extra = "") {
  dialog.innerHTML = `<form><div class="heading"><h2>${esc(title)}</h2><div class="spacer"></div>${btn("close", "", "x", "flat", "Close")}</div>${body}<div id="error"></div>${ok ? '<div class="actions">' + extra + '<div class="spacer"></div>' + btn("close", "Cancel") + '<button class="primary">' + ok + "</button></div>" : ""}</form>`;
  dialog.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target,
      b = e.submitter;
    if (!b) return;
    b.disabled = true;
    try {
      await submit(Object.fromEntries(new FormData(form)));
    } catch (err) {
      form.querySelector("#error").textContent = err.message;
    } finally {
      b.disabled = false;
    }
  };
  dialog.showModal();
  paint();
}
const field = (name, label, val = "", type = "input", attrs = "") =>
  `<label>${esc(label)}${type == "area" ? `<textarea required name="${name}" ${attrs}>${esc(val)}</textarea>` : `<input required maxlength="240" name="${name}" value="${esc(val)}" ${attrs}>`}</label>`;
const select = (key, label, options, current) =>
  `<label>${label}<select name="${key}">${options.map(([id, name]) => `<option value="${esc(id)}" ${id == current ? "selected" : ""}>${esc(name)}</option>`).join("")}</select></label>`;
const save = async (p) => {
  apply(await api("save", { p }));
  toast("Saved to project files");
};
function rule(id) {
  const p = structuredClone(s.p),
    r = p.rules[id];
  modal(
    r ? "Edit rule" : "Add rule",
    field(
      "scope",
      "Applies to",
      r?.scope || "Project",
      "input",
      'list="scopes"',
    ) +
      '<datalist id="scopes"><option>Project</option>' +
      p.team.map((a) => "<option>" + esc(a.name) + "</option>").join("") +
      "</datalist>" +
      field("text", "Rule", r?.text) +
      field("why", "Reason or source", r?.why),
    r ? "Save changes" : "Add rule",
    (data) => {
      if (r) p.rules[id] = data;
      else p.rules.push(data);
      return save(p);
    },
    r ? btn("delete:" + id, "Delete", "", "danger") : "",
  );
}
function create() {
  modal(
    "New project",
    field("name", "Project name") +
      field("goal", "What are you building?", "", "area") +
      field("audience", "Who is it for?") +
      select(
        "size",
        "How do you want to work?",
        [
          ["Solo", "Solo · one orchestrator"],
          ["Lean", "Lean · orchestrator, builder and reviewer"],
          ["Studio", "Studio · three leads and three workers"],
        ],
        "Lean",
      ) +
      "<p>Creates a new folder in your Tenet workspace with starter rules and editable docs. You can include a Codex draft in the brief.</p>" +
      btn("draft", "Draft with Codex", "sparkles") +
      "<p>Optional. Sends this form to your Codex account.</p>" +
      '<div id="draft"></div>',
    "Create project",
    async (data) => {
      if (data.draft)
        data.goal += "\n\n## Proposed plan for review\n" + data.draft;
      page = "Team";
      view = innerWidth < 640 ? "List" : "Map";
      apply(await api("create", data));
      toast("Project created");
    },
  );
}
async function act(action) {
  const [key, id] = action.split(":"),
    p = structuredClone(s.p);
  if (key.startsWith("stack")) return stackAction(key, id);
  if (key === "discardImport")
    return modal(
      "Discard this import draft?",
      "This clears the browser draft. Your original project remains untouched.",
      "Discard draft",
      () => {
        clearWizard();
        startImport();
      },
    );
  if (key === "import") return startImport();
  if (key === "version") return compareVersion(id);
  if (key.startsWith("flow")) return processAction(key, id);
  if (key == "close") {
    delete sessionStorage.resumeOnReload;
    return dialog.close();
  }
  if (key == "page") {
    resetFlow();
    page = id;
    draw();
    return;
  }
  if (key == "projects")
    return modal(
      "Projects",
      Object.entries(s.projects)
        .map(([id, name]) =>
          btn(
            "switch:" + id,
            name + (id === s.id && s.sample ? " · Sample" : ""),
            id == s.id ? "check" : "folder",
            "project",
          ),
        )
        .join("") +
        btn("new", "New project", "plus", "primary project") +
        btn(
          "import",
          localStorage.getItem(draftKey)
            ? "Import existing project · Resume"
            : "Import existing project",
          "folder-input",
          "project",
        ),
    );
  if (key == "switch") {
    const state = await api("load", { id });
    page = "Team";
    view = innerWidth < 640 ? "List" : "Map";
    return apply(state);
  }
  if (key == "new") return create();
  if (key == "draft") {
    const form = $("form"),
      out = $("#draft"),
      data = Object.fromEntries(new FormData(form));
    if (!form.reportValidity()) return;
    out.textContent = "Consulting Codex…";
    $("[data-act=draft]").disabled = true;
    form.querySelector(".primary").disabled = true;
    try {
      out.innerHTML = field(
        "draft",
        "Editable proposal",
        (await api("draft", { brief: JSON.stringify(data) })).answer,
        "area",
      );
    } catch (e) {
      out.textContent = e.message;
    } finally {
      form.querySelector("[data-act=draft]").disabled = false;
      form.querySelector(".primary").disabled = false;
    }
    return;
  }
  if (key == "ask") return ask(Object.keys(s.pending)[id]);
  if (key == "folder" || key == "handoff") {
    const folder = key == "folder";
    return modal(
      folder ? "Project folder" : "Orchestrator handoff",
      (folder
        ? ""
        : Object.keys(s.pending).length
          ? '<p class="warn">Review external changes before starting work.</p>'
          : "") +
        '<pre id="copytext">' +
        esc(
          folder
            ? s.path
            : (s.docs["HANDOFF.md"].includes("Keep the active chat")
                ? ""
                : "Keep the active chat’s harness, model and thinking level regardless of any launch preference. ") +
                s.docs["HANDOFF.md"],
        ) +
        "</pre>" +
        btn("copy", folder ? "Copy path" : "Copy prompt", "copy", "primary"),
    );
  }
  if (key == "copy") {
    await navigator.clipboard.writeText($("#copytext").textContent);
    return toast("Copied");
  }
  if (key == "refresh") {
    apply(await api("load"));
    return toast("Scanned project files");
  }
  if (key == "map" || key == "list") {
    view = key == "map" ? "Map" : "List";
    return draw();
  }
  if (key === "agent" || key === "add") return openEditor(id);
  if (key === "child") return openEditor(null, id);
  if (key === "enhance") return improve();
  if (key === "arrange") {
    arrange();
    storeLayout();
    return fit();
  }
  if (key === "dismiss") {
    if (JSON.stringify(editing.team) !== JSON.stringify(stackTeam()))
      return modal(
        "Discard team edits?",
        "Your layout will be kept.",
        "Discard edits",
        () => {
          dialog.close();
          closeEditor();
        },
      );
    return closeEditor();
  }
  if (key === "dropNode") {
    const a = editing.team.find((t) => t.id === selected);
    if (!a?.parent) return;
    return modal(
      "Remove agent?",
      "Direct reports will move to the parent agent when you save the team.",
      "Remove",
      () => {
        editing.team = editing.team.filter((t) => t !== a);
        editing.team.forEach((t) => {
          if (t.parent === a.id) t.parent = a.parent;
        });
        dialog.close();
        openEditor(a.parent);
      },
    );
  }
  if (key == "delete") {
    p.rules.splice(+id, 1);
    return modal(
      "Delete rule?",
      "This removes the rule from the approved file.",
      "Confirm",
      () => save(p),
    );
  }
  if (key == "audit") {
    const findings = [];
    p.rules.forEach((r, i) => {
      const reason = [];
      if (/\b(always|never|every|all)\b/i.test(r.text))
        reason.push("Broad wording. Check for exceptions or a narrower scope.");
      if (
        p.rules
          .slice(0, i)
          .some((t) => t.text.toLowerCase() == r.text.toLowerCase())
      )
        reason.push("Repeated wording. Compare the scopes.");
      if (reason.length)
        findings.push(
          '<button class="entry" data-act="rule:' +
            i +
            '"><strong>' +
            esc(r.text) +
            "</strong><p>" +
            reason.join(" ") +
            "</p></button>",
        );
    });
    for (const [file, body] of Object.entries(s.observed)) {
      if (["docs/RULES.md", "AGENTS.md", "HANDOFF.md"].includes(file)) continue;
      for (const line of body.split("\n"))
        if (/\b(always|never|must|required)\b/i.test(line))
          findings.push(
            "<article><small>" +
              esc(file) +
              "</small><br>" +
              esc(line) +
              "</article>",
          );
    }
    return modal(
      "Rule audit",
      "<p>Checks approved rules for broad or repeated wording and other Markdown for possible instructions. These are clues for review.</p>" +
        (findings.join("") || "No matches in this scan.") +
        (Object.keys(s.pending).length
          ? btn(
              "page:Changes",
              "Review outside changes",
              "git-pull-request",
              "project",
            )
          : ""),
    );
  }
  if (key == "rule") return rule(id);
  if (key == "doc") {
    const f = Object.keys(s.docs)[id],
      editor = {
        "docs/PROCESS.md": "page:Process",
        "docs/PRD.md": "edit:prd",
        "docs/RULES.md": "page:Rules",
        "docs/TEAM.md": "page:Team",
      }[f];
    return modal(
      f,
      "<article>" +
        markdown(s.docs[f]) +
        "</article>" +
        (editor ? btn(editor, "Edit source", "pencil") : ""),
    );
  }
  if (key == "edit")
    return modal(
      "Edit " + (id == "prd" ? "brief" : "process"),
      field("body", "Markdown", p[id], "area", 'class="tall"'),
      "Save changes",
      (data) => save({ ...p, [id]: data.body }),
    );
  if (key == "revise") {
    const file = "docs/RULES.md";
    return modal(
      "Review rules",
      field(
        "revision",
        "Edit scope, wording and reason",
        s.observed[file] || s.docs[file],
        "area",
        'class="tall"',
      ),
      "Save and accept",
      async (data) =>
        apply(await api("resolve", { file, accept: true, ...data })),
    );
  }
  if (key == "restore" || key == "accept") {
    const file = Object.keys(s.pending)[id];
    return modal(
      key == "restore" ? "Restore approved file?" : "Accept current file?",
      esc(file) + diff(s.pending[file]),
      "Confirm",
      async () =>
        apply(await api("resolve", { file, accept: key == "accept" })),
    );
  }
  if (key == "help")
    return modal(
      "Team map",
      "Drag cards to move them or drag empty space to pan. Scroll to zoom. Click + to add a worker. Drag + to empty space to place a new worker or onto a worker to reassign it. Click cards to switch between drafts. Change Reports to for reassignment. Save team applies all edits. Auto-arrange resets positions.",
    );
  if (key == "fit") return fit();
  if (key == "reset") return scaleTo(1);
  if (key === "plus" || key === "minus")
    scaleTo(zoom + (key === "plus" ? 0.1 : -0.1));
}
document.addEventListener("click", async (e) => {
  const a = e.target.closest("[data-act]")?.dataset.act;
  if (!a) return;
  if (
    flowDraft &&
    ["page", "projects", "ask", "refresh", "handoff"].includes(a.split(":")[0])
  )
    return toast("Save or discard your process draft first.");
  if (
    editing &&
    (a.startsWith("stack") ||
      [
        "page",
        "refresh",
        "switch",
        "projects",
        "list",
        "map",
        "handoff",
        "ask",
      ].includes(a.split(":")[0]))
  ) {
    if (JSON.stringify(editing.team) !== JSON.stringify(stackTeam()))
      return toast("Save or discard your team edits first.");
    closeEditor();
  }
  if (a.startsWith("page:")) dialog.close();
  try {
    await act(a);
  } catch (err) {
    toast(err.message);
  }
});
window.onresize = fit;
async function sync() {
  if (
    flowDraft ||
    flowDrag ||
    editing ||
    dialog.open ||
    pendingRequest ||
    document.hidden ||
    drag
  )
    return;
  pendingRequest = true;
  const current = s;
  try {
    const state = await api("load");
    if (
      !flowDraft &&
      !editing &&
      !dialog.open &&
      s === current &&
      (!s ||
        s.rev !== state.rev ||
        JSON.stringify(s.projects) != JSON.stringify(state.projects))
    )
      apply(state);
  } catch (err) {
    if (!s && localStorage.project) {
      localStorage.removeItem("project");
      return;
    }
    toast(err.message);
  } finally {
    pendingRequest = false;
  }
}
bindCanvas();
api("catalog")
  .then((data) => (models = data))
  .catch(() => toast("Catalog unavailable. Manual entry is available."))
  .finally(sync);
setInterval(sync, 5000);
