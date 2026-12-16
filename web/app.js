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
  "#9943fa",
  "#0854ff",
  "#13bf72",
  "#f2a117",
  "#fc4995",
  "#00bcd8",
  "#ee6744",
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
function toast(t, saved = false) {
  clearTimeout(timer);
  clearTimeout(draftToastTimer);
  const badge = $("#toast");
  badge.textContent = t;
  badge.className = saved ? "show savedToast" : "show";
  timer = setTimeout(() => (badge.className = ""), saved ? 1900 : 4200);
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
function rememberSetting(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    toast("Browser storage full. This preference is temporary.");
  }
}
function apply(state) {
  if (editing) closeEditor();
  if (
    s?.id !== state.id ||
    s?.p.process !== state.p.process ||
    (s?.rev !== state.rev && (studio || flowDraft))
  )
    resetFlow();
  if (s?.id !== state.id) viewedStack = null;
  const initial = !s;
  s = state;
  rememberSetting("project", s.id);
  dialog.close();
  if (s.empty) emptyProjects();
  else draw();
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
  Team: ["Team", "users"],
  Process: ["Process", "network"],
  Rules: ["Rules", "shield-check"],
  Documents: ["Files", "folder"],
  Changes: ["Review", "circle-check"],
  Activity: ["History", "history"],
};
const narrow = matchMedia("(max-width: 760px)");
const root = document.documentElement;
root.dataset.theme = localStorage.tenetTheme === "dark" ? "dark" : "light";
root.classList.toggle("compact", localStorage.tenetCompact === "true");
function railButton(action, label, symbol, current = false, badge = 0) {
  return `<button data-act="${action}" title="${label}" aria-label="${label}${badge ? ", " + badge + " pending" : ""}" ${current ? 'aria-current="page"' : ""}>${icon(symbol)}<span>${label}</span>${badge ? "<b>" + badge + "</b>" : ""}</button>`;
}
function draftLinks() {
  const drafts = savedTeamDrafts().map(({ id, name }) =>
    btn("resumeTeam:" + id, name + " · Team draft", "users", "project"),
  );
  if (hasProcessDraft())
    drafts.push(btn("resumeProcess", "Process draft", "network", "project"));
  return drafts;
}
function proposalLinks() {
  const links = [];
  const key = "tenet-chat-" + s.id;
  const chat = unsavedChats.get(key) || readTeamState(key, {});
  const turn = chat.history?.at(-1);
  if (!chat.job && !turn?.savedVersion && turn?.review?.rev === s.rev)
    links.push(
      btn("ask", "Ask AI · " + turn.review.file, "sparkles", "project"),
    );
  const audits = readTeamState("tenet-rule-audit-" + s.id, {});
  const report = audits.reports?.[audits.active || 0];
  if (
    report?.result?.rev === s.rev &&
    !report.applied &&
    report.selected?.length
  )
    links.push(
      btn(
        "audit",
        "Rule audit · " + report.selected.length + " selected",
        "scan-search",
        "project",
      ),
    );
  return links;
}
function emptyProjects() {
  $("#rail").innerHTML =
    '<div class="brand"><img width="30" src="/mark.svg" alt="">Tenet</div>';
  $("header").innerHTML =
    "<strong>Projects</strong><div class=spacer></div>" + themeButton();
  main.className = "workspace";
  main.innerHTML = block(
    "No active projects",
    "Start a project or re-add a folder from disk.",
    btn("new", "New project", "plus", "primary project") +
      btn("import", "Import existing project", "folder-input", "project") +
      btn("storage", "Storage", "hard-drive", "project") +
      btn("removed", "Removed projects", "archive", "project"),
  );
  paint();
}
function renderRail() {
  if (s.empty) return emptyProjects();
  const compact = root.classList.contains("compact") && !narrow.matches;
  const count =
    Object.keys(s.pending).length +
    draftLinks().length +
    proposalLinks().length;
  $("#rail").innerHTML =
    `<div class="brand"><img width="30" height="30" src="/mark.svg" alt=""><span>Tenet</span>${btn("collapse", "", narrow.matches ? "x" : compact ? "chevrons-right" : "chevrons-left", "", compact ? "Expand navigation" : "Collapse navigation")}</div>
    <button class="selector" data-act="projects" aria-label="Projects · ${esc(s.p.name)}" title="${esc(s.p.name)}">${icon("layers-3")}<strong>${esc(s.p.name)}</strong>${icon("chevron-down")}</button>` +
    Object.entries(pages)
      .map(
        ([k, [label, symbol]]) =>
          (k === "Changes" ? "<hr>" : "") +
          railButton(
            "page:" + k,
            label,
            symbol,
            page === k,
            k === "Changes" ? count : 0,
          ),
      )
      .join("") +
    '<div class="spacer"></div><hr>' +
    railButton(
      "folder",
      s.live
        ? "Live folder"
        : s.archive
          ? "Copy only · Link live"
          : "Project folder",
      "folder",
    ) +
    railButton("handoff", "Handoff", "upload") +
    railButton("help", "Help", "circle-help");
}
function themeButton() {
  const dark = root.dataset.theme === "dark";
  return btn(
    "theme",
    "",
    dark ? "moon" : "sun",
    "flat theme",
    dark ? "Use light theme" : "Use dark theme",
  );
}
function draw() {
  renderRail();
  const label = pages[page][0];
  document.title = label + " · " + s.p.name + " · Tenet";
  $("header").innerHTML =
    btn("menu", "", "menu", "flat mobileMenu", "Open navigation") +
    '<div class="contextBar">' +
    (page === "Team"
      ? stackBar()
      : page === "Process"
        ? ""
        : `<strong>${label}</strong><span class="bar"></span><small>Revision ${s.rev}</small>`) +
    "</div>" +
    (page === "Team"
      ? btn("teamHelper", "Team Helper", "users", "helperButton")
      : "") +
    themeButton() +
    '<span class="bar"></span>' +
    btn("ask", "Ask AI", "sparkles", "ask", "Ask AI");
  if (page === "Process") return renderProcess();
  main.className =
    page === "Team" ? (view === "Map" ? "canvas" : "teamList") : "workspace";
  main.innerHTML = page === "Team" ? team() : section();
  if (page === "Team") startTimeline();
  if ($("#world")) fit();
  paint();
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
function block(title, subtitle, body, actions = "") {
  return `<div class="sheet"><div class="heading"><div><h1>${title}</h1><p>${subtitle}</p></div><div class="spacer"></div>${actions}</div>${body}</div>`;
}
const diff = (t, before = "Approved", after = "Proposed") =>
  '<pre class="diff">' +
  t
    .split("\n")
    .map((line, index) => {
      if (index === 0 && line === "--- Approved") line = "--- " + before;
      if (index === 1 && line === "+++ Current") line = "+++ " + after;
      const kind = line.startsWith("+")
        ? "green"
        : line.startsWith("-")
          ? "red"
          : line.startsWith("@@")
            ? "hunk"
            : "";
      return `<span class="${kind}">${esc(line)}</span>`;
    })
    .join("\n") +
  "</pre>";
function fileDiff(changes, before, after) {
  return Object.entries(changes)
    .map(
      ([file, text]) =>
        "<h3>" + esc(file) + "</h3>" + diff(text, before, after),
    )
    .join("");
}
function section() {
  const files = Object.keys(s.pending);
  const warning = files.length
    ? btn(
        "page:Changes",
        files.length +
          " external file change" +
          (files.length === 1 ? "" : "s") +
          " to review",
        "git-pull-request",
        "notice",
      )
    : "";
  if (page === "Rules")
    return block(
      "Project rules",
      "Open a rule to edit its scope, wording or reason.",
      warning +
        (s.p.rules
          .map(
            (r, i) =>
              `<button class="ruleLine" data-act="rule:${i}"><small>${esc(r.scope)}</small><span><strong>${esc(r.text)}</strong><span>${esc(r.why)}</span></span>${icon("pencil")}</button>`,
          )
          .join("") ||
          "<p>No rules yet. Add a rule or run an audit to get started.</p>"),
      btn("audit", "Audit rules", "scan-search") +
        btn("rule:new", "Add rule", "plus", "primary"),
    );
  if (page === "Documents") {
    const groups = [true, false]
      .map((managed) => {
        const rows = Object.keys(s.docs)
          .map((f, i) => {
            if (managedFiles.includes(f) !== managed) return "";
            return `<button class="fileLine" data-act="doc:${i}">${icon("file-text")}<strong>${esc(f)}</strong><small class="${f in s.pending ? "warn" : ""}">${f in s.pending ? "On disk · Unreviewed" : "Approved"}</small>${icon("chevron-right")}</button>`;
          })
          .join("");
        return rows
          ? "<h2>" + (managed ? "Managed files" : "References") + "</h2>" + rows
          : "";
      })
      .join("");
    return block(
      "Project files",
      "Read approved Markdown or open its source editor.",
      warning +
        groups +
        (s.archive
          ? "<details><summary>Archived originals · " +
            Object.keys(s.archive).length +
            "</summary><p>Stored in .agentswarm-archive/originals and excluded from scans and AI reviews.</p><pre>" +
            esc(Object.keys(s.archive).join("\n")) +
            "</pre></details>"
          : ""),
      btn("folder", "Project folder", "folder") +
        btn("refresh", "Scan files", "refresh-cw"),
    );
  }
  if (page === "Activity")
    return block(
      "Project history",
      "Compare a saved version with the current project before restoring it.",
      warning +
        s.history
          .map((h, i) => {
            const rev = s.rev - i,
              available = s.versions.includes(rev);
            const names = Array.isArray(h.changes)
              ? h.changes
              : Object.keys(h.changes);
            return `<details class="record"><summary><span>v${rev}</span><strong>${esc(h.title)}</strong><time>${esc(new Date(h.time).toLocaleString())}</time></summary>
          <p>${names.length ? esc(names.join(" · ")) : "Project settings only"}</p>
          ${available ? btn("version:" + rev, "Compare version " + rev, "history") : "<small>Predates document snapshots</small>"}
          ${Array.isArray(h.changes) ? "" : fileDiff(h.changes, "Before", "After")}</details>`;
          })
          .join(""),
    );
  const drafts = draftLinks(),
    proposals = proposalLinks();
  return block(
    "Review changes",
    "External edits are already on disk. Drafts stay in this browser until you save.",
    (proposals.length ? "<h2>AI proposals</h2>" + proposals.join("") : "") +
      (drafts.length ? "<h2>Browser drafts</h2>" + drafts.join("") : "") +
      "<h2>On disk · " +
      files.length +
      "</h2>" +
      (files
        .map((f, i) => {
          const generated = [
            "AGENTS.md",
            "docs/TEAM.md",
            "HANDOFF.md",
          ].includes(f);
          const sample =
            s.sample &&
            f === "docs/RULES.md" &&
            s.pending[f] === s.history.at(-2)?.changes?.[f];
          return `<article class="change"><h3>${esc(f)}</h3><small>${sample ? "Sample edit · Practice reviewing this rule" : "External edit · Author unknown"}</small>
        ${/^[+][^+].*\b(always|never|must|every)\b/im.test(s.pending[f]) ? '<p class="warn">Possible scope expansion. Should this apply to every task?</p>' : ""}
        ${diff(s.pending[f], "Approved", "On disk")}
        ${generated ? "<p>Tenet generates this file. Copy any edits you need before restoring it, then update the team.</p>" : "<p>Approval covers the entire file.</p>"}
        <div class="actions">${btn("ask:" + i, "Ask AI", "sparkles")}${f in s.docs ? btn("restore:" + i, "Restore file") : ""}${f === "docs/RULES.md" ? btn("revise", "Edit before accepting") : ""}${generated ? "" : btn("accept:" + i, "Approve file", "check", "primary")}</div></article>`;
        })
        .join("") || '<p class="empty">No outside changes detected.</p>'),
    btn("refresh", "Scan now", "refresh-cw"),
  );
}
function modal(title, body, ok, submit, extra = "") {
  dialog.innerHTML = `<form><div class="heading"><h2 id="dialogTitle">${esc(title)}</h2><div class="spacer"></div>${btn("close", "", "x", "flat", "Close")}</div>${body}<div id="error" role="alert"></div>${ok ? '<div class="actions">' + extra + '<div class="spacer"></div>' + btn("close", "Cancel") + '<button class="primary">' + ok + "</button></div>" : ""}</form>`;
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
  dialog.scrollTop = 0;
  paint();
}
const field = (name, label, val = "", type = "input", attrs = "") =>
  `<label>${esc(label)}${type == "area" ? `<textarea required name="${name}" ${attrs}>${esc(val)}</textarea>` : `<input required maxlength="240" name="${name}" value="${esc(val)}" ${attrs}>`}</label>`;
const select = (key, label, options, current) =>
  `<label>${label}<select name="${key}">${options.map(([id, name]) => `<option value="${esc(id)}" ${id == current ? "selected" : ""}>${esc(name)}</option>`).join("")}</select></label>`;
async function reviewProject(p) {
  const form = dialog.querySelector("form");
  const { changes } = await api("savePreview", { p });
  if (!form.isConnected || !dialog.open) return;
  if (!Object.keys(changes).length)
    throw Error("There are no changes to save.");
  modal(
    "Review file changes",
    "<p>These edits will update the approved project files.</p>" +
      fileDiff(changes),
    "Save changes",
    async () => {
      apply(await api("save", { p, preview: changes }));
      toast("Project files saved · Revision " + s.rev);
    },
    btn("returnForm", "Back", "arrow-left"),
  );
  dialog.querySelector('[data-act="returnForm"]').onclick = () => {
    dialog.replaceChildren(form);
    form.querySelector("input,textarea,button.primary")?.focus();
  };
}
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
      field("text", "Rule", r?.text, "area") +
      field("why", "Reason or source", r?.why, "area"),
    "Review changes",
    (data) => {
      p.rules[r ? id : s.p.rules.length] = data;
      return reviewProject(p);
    },
    r ? btn("delete:" + id, "Delete", "", "danger") : "",
  );
}
function create() {
  const key = "tenet-new-project";
  const saved = readTeamState(key, {});
  const plan = (value) =>
    value ? field("draft", "Proposed plan · Editable", value, "area") : "";
  modal(
    "New project",
    field("name", "Project name", saved.name) +
      field("goal", "What are you building?", saved.goal, "area") +
      field("audience", "Who is it for?", saved.audience) +
      '<fieldset class="starter"><legend>Starting team</legend>' +
      [
        ["Solo", "One orchestrator", [0]],
        ["Lean", "Builder and reviewer", [0, 2, 3]],
        ["Studio", "Leads and specialists", [0, 1, 2, 3, 4, 5, 6]],
      ]
        .map(
          ([size, label, portraits]) =>
            `<label><input type="radio" name="size" value="${size}" ${(saved.size || "Lean") === size ? "checked" : ""}>
          <strong>${size}</strong><span class="portraits">${portraits.map((color) => avatar({ color })).join("")}</span><small>${label}</small></label>`,
        )
        .join("") +
      "</fieldset><p>Creates a new folder with starter rules and editable files.</p>" +
      btn("draft", "Draft with Codex", "sparkles") +
      "<p>Optional. Sends the form to Codex. The proposed plan goes in the brief.</p>" +
      '<div id="draft">' +
      plan(saved.draft) +
      '</div><small id="newStatus" role="status"></small>',
    "Create project",
    async (data) => {
      if (data.draft)
        data.goal += "\n\n## Proposed plan for review\n" + data.draft;
      const created = await api("create", data);
      localStorage.removeItem(key);
      page = "Team";
      view = innerWidth < 640 ? "List" : "Map";
      apply(created);
      toast("Project created");
    },
    btn("clearNew", "Clear form", "", "flat"),
  );
  const form = dialog.querySelector("form");
  form.oninput = () => {
    try {
      localStorage.setItem(
        key,
        JSON.stringify(Object.fromEntries(new FormData(form))),
      );
      $("#newStatus").textContent = "Draft saved in this browser";
    } catch {
      $("#newStatus").textContent = "Storage full · Keep this window open";
    }
  };
  form.querySelector("[data-act=clearNew]").onclick = () => {
    localStorage.removeItem(key);
    create();
  };
}
function destination() {
  return (
    "<p><strong>" +
    (s.live
      ? "Live project"
      : s.archive
        ? "Working copy only"
        : "Project folder") +
    "</strong></p><pre>" +
    esc(s.path) +
    "</pre>" +
    (s.archive && !s.live
      ? '<p class="warn">Agents in the original folder won’t see these edits. Use Copy only · Link live to connect that folder.</p>'
      : "")
  );
}
function liveFolder() {
  const id = s.id,
    rev = s.rev;
  modal(
    "Connect a live folder",
    destination() +
      field(
        "path",
        "Live project folder on the Tenet machine",
        s.source || "",
      ) +
      "<p>Choose the checkout your agent uses. Preview compares approved documents only. Browser drafts, code and Git history stay untouched.</p>",
    "Compare folders",
    async ({ path }) => {
      const request = { id, rev, path };
      const proof = await api("linkPreview", request);
      if (!dialog.open || s.id !== id) return;
      const rows = Object.entries(proof.changes);
      modal(
        "Review live folder",
        "<p>Future saves and scans will use this folder. The working copy will stop receiving updates.</p><pre>" +
          esc(path) +
          "</pre>" +
          (rows.length
            ? "<p>Replace or create " +
              rows.length +
              " files. Red shows the current live text. Green shows the approved copy. Replaced originals are backed up in Tenet storage.</p>"
            : "<p>All tracked files match. No file writes needed.</p>") +
          rows
            .map(
              ([file, patch]) =>
                "<details><summary>" +
                esc(file) +
                "</summary>" +
                diff(patch) +
                "</details>",
            )
            .join("") +
          (proof.retained.length
            ? "<p>Keeping newer live references unchanged</p><pre>" +
              esc(proof.retained.join("\n")) +
              "</pre>"
            : "") +
          (proof.untouched.length
            ? "<details><summary>" +
              proof.untouched.length +
              " other documents stay outside Tenet and may still contain instructions</summary><pre>" +
              esc(proof.untouched.join("\n")) +
              "</pre></details>"
            : ""),
        rows.length ? "Write files and link live" : "Link live folder",
        async () => {
          apply(await api("linkLive", { ...request, token: proof.token }));
          toast("Live folder connected · Future saves go here");
        },
      );
    },
  );
}
async function act(action) {
  if (action === "linkLive") return liveFolder();
  const [key, id] = action.split(":"),
    p = structuredClone(s.p);
  if (key === "theme") {
    root.dataset.theme = root.dataset.theme === "light" ? "dark" : "light";
    rememberSetting("tenetTheme", root.dataset.theme);
    $("header .theme").outerHTML = themeButton();
    paint();
    $("header .theme").focus();
    return;
  }
  if (key === "collapse" || key === "menu") {
    if (narrow.matches) return mobileNavigation(key === "menu");
    rememberSetting("tenetCompact", root.classList.toggle("compact"));
    renderRail();
    paint();
    $('#rail [data-act="collapse"]').focus();
    positionEditor();
    return;
  }
  if (key === "resumeTeam" || key === "resumeProcess") {
    page = key === "resumeTeam" ? "Team" : "Process";
    if (page === "Team") viewedStack = id;
    draw();
    if (page === "Process") resumeCreator();
    return;
  }
  if (key === "teamHelper") return teamHelper();
  if (key.startsWith("team")) return teamAction(key, id);
  if (key === "editUndo" || key === "editRedo")
    return travelEdits(key === "editRedo");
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
    $("#toast").className = "";
    resetFlow();
    page = id;
    draw();
    main.scrollTop = 0;
    main.focus({ preventScroll: true });
    return;
  }
  if (key === "storage") return projectStorage();
  if (key === "restartProject")
    return startImport({
      id: s.id,
      path: s.live || s.source || (s.archive ? "" : s.path),
      name: s.p.name,
      locked: !!s.live,
    });
  if (key === "removed") {
    const rows = await api("removedProjects");
    modal(
      "Removed projects",
      "<p>Re-add a project by starting onboarding from its current files. Previous settings stay archived.</p>" +
        (rows
          .map(
            (row) =>
              btn("readd:" + row.id, row.name, "folder-input", "project") +
              "<pre>" +
              esc(row.path) +
              "</pre>",
          )
          .join("") || "<p>No removed projects.</p>"),
    );
    return;
  }
  if (key === "readd") {
    const row = (await api("removedProjects")).find((x) => x.id === id);
    if (!row) throw Error("Project list changed. Reopen Removed projects.");
    return startImport({ ...row, removed: true });
  }
  if (key === "removeProject") {
    const draft = importInMemory
      ? wizard
      : JSON.parse(localStorage.getItem(draftKey));
    if (draft?.reset?.id === s.id) return startImport();
    return modal(
      "Remove " + s.p.name + " from Tenet?",
      "<p>Stop managing this folder and remove the project from the active list.</p><pre>" +
        esc(s.path) +
        "</pre><p>All files stay on disk. Tenet archives the project record and keeps backups and history. Re-adding starts fresh without old browser drafts or inactive teams.</p>",
      "Remove from Tenet",
      async () => {
        const result = await api("removeProject");
        page = "Team";
        localStorage.removeItem("project");
        apply(await api("load", { id: result.next }));
        toast("Removed from Tenet · Files kept");
      },
    );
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
        "<hr><h3>" +
        esc(s.p.name) +
        "</h3>" +
        btn("folder", "Current project folder", "folder", "project") +
        btn("restartProject", "Reset from disk", "refresh-cw", "project") +
        btn("removeProject", "Remove from Tenet", "trash-2", "danger project") +
        "<hr>" +
        btn("storage", "Storage", "hard-drive", "project") +
        btn("removed", "Removed projects", "archive", "project") +
        btn("new", "New project", "plus", "primary project") +
        btn(
          "import",
          importInMemory || localStorage.getItem(draftKey)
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
    const form = $("dialog form"),
      out = $("#draft"),
      data = Object.fromEntries(new FormData(form));
    if (!form.reportValidity()) return;
    const progress = form.querySelector("#newStatus");
    progress.textContent = "Consulting Codex…";
    $("[data-act=draft]").disabled = true;
    form.querySelector(".primary").disabled = true;
    try {
      const response = await api("draft", { brief: JSON.stringify(data) });
      if (!form.isConnected || !dialog.open) return;
      out.innerHTML = field(
        "draft",
        "Proposed plan · Editable",
        response.answer,
        "area",
      );
      form.oninput();
      out.querySelector("textarea").focus();
    } catch (e) {
      progress.textContent = e.message;
    } finally {
      form.querySelector("[data-act=draft]").disabled = false;
      form.querySelector(".primary").disabled = false;
    }
    return;
  }
  if (key === "askDoc") return ask(Object.keys(s.docs)[id]);
  if (key == "ask") return ask(Object.keys(s.pending)[id]);
  if (key == "folder" || key == "handoff") {
    const folder = key == "folder";
    return modal(
      folder ? "Project folder" : "Orchestrator handoff",
      (folder
        ? "<p>Approved saves go to this " +
          (s.live
            ? "live folder"
            : s.archive
              ? "working copy only. Your original project is separate"
              : "project folder") +
          ".</p>"
        : Object.keys(s.pending).length
          ? '<p class="warn">Review external changes before starting work.</p>'
          : "") +
        (folder
          ? ""
          : destination() +
            "<p>Copy the approved instructions into a new session. Browser drafts are excluded.</p>") +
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
        btn("copy", folder ? "Copy path" : "Copy prompt", "copy", "primary") +
        (s.archive && !s.live
          ? btn("linkLive", "Connect live folder", "folder")
          : "") +
        (folder && s.backup
          ? "<p>Originals backed up at</p><pre>" + esc(s.backup) + "</pre>"
          : ""),
    );
  }
  if (key == "copy") {
    const content = $("#copytext");
    try {
      await navigator.clipboard.writeText(content.textContent);
      content.parentElement.querySelector('[data-act="copy"]').textContent =
        "Copied";
    } catch {
      window.getSelection().selectAllChildren(content);
      $("#error").textContent =
        "Clipboard unavailable. Copy the selected text manually.";
    }
    return;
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
  if (key === "dismiss") return teamAction("teamDiscard");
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
      "Review removal",
      () => reviewProject(p),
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
    return rulesAudit(findings.join("") || "No matches in this scan.");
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
      (f in s.pending
        ? btn(
            "page:Changes",
            "Review external edits",
            "git-pull-request",
            "notice",
          )
        : "") +
        "<article>" +
        markdown(s.docs[f]) +
        "</article>" +
        btn("askDoc:" + id, "Ask AI", "sparkles", "ask") +
        (editor ? btn(editor, "Edit source", "pencil") : ""),
    );
  }
  if (key == "edit")
    return modal(
      "Edit " + (id == "prd" ? "brief" : "process"),
      field("body", "Markdown", p[id], "area", 'class="tall"'),
      "Review changes",
      (data) => reviewProject({ ...p, [id]: data.body }),
    );
  if (key === "revise") {
    const file = "docs/RULES.md";
    return modal(
      "Edit external rules",
      field(
        "revision",
        "Edit scope, wording and reason",
        s.observed[file] || s.docs[file],
        "area",
        'class="tall"',
      ),
      "Review entire file",
      ({ revision }) => {
        const form = dialog.querySelector("form");
        modal(
          "Approve all rules?",
          "<h3>Approved</h3><pre>" +
            esc(s.docs[file]) +
            "</pre><h3>On disk</h3><pre>" +
            esc(s.observed[file]) +
            "</pre><h3>Proposed file</h3><pre>" +
            esc(revision) +
            "</pre>",
          "Write and approve file",
          async () =>
            apply(await api("resolve", { file, accept: true, revision })),
          btn("backRules", "Back", "arrow-left"),
        );
        dialog.querySelector('[data-act="backRules"]').onclick = () =>
          dialog.replaceChildren(form);
      },
    );
  }
  if (key === "restore" || key === "accept") {
    const file = Object.keys(s.pending)[id],
      restore = key === "restore";
    return modal(
      restore ? "Restore approved file?" : "Approve entire file?",
      "<strong>" +
        esc(file) +
        "</strong><p>" +
        (restore
          ? "The approved version will replace the current file on disk."
          : "All external edits below will become the approved version.") +
        "</p>" +
        diff(s.pending[file], "Approved", "On disk"),
      restore ? "Restore file" : "Approve entire file",
      async () => apply(await api("resolve", { file, accept: !restore })),
    );
  }
  if (key === "help")
    return modal(
      "Working in Tenet",
      "<h3>Team</h3><p>Select a role to edit it. Click + to add a report or drag it to a worker to reassign them. Use Reports to for keyboard editing. Drag the canvas to pan, scroll to zoom, or use Fit. Layout stays in this browser.</p>" +
        "<h3>Process</h3><p>Choose a step to change its owner, instructions or paths. Review the resulting Markdown before saving.</p>" +
        "<h3>Review and History</h3><p>Review lists browser drafts and outside file edits. AI suggestions need your approval. History compares saved versions and lets you restore managed files.</p>" +
        "<h3>Local workspace</h3><p>Open the project menu to import or create a project. Use Handoff to copy the current approved prompt.</p>" +
        btn("folder", "Project folder", "folder") +
        " " +
        btn("page:Changes", "Open Review", "circle-check"),
    );
  if (key == "fit") return fit();
  if (key == "reset") return scaleTo(1);
  if (key === "plus" || key === "minus")
    scaleTo(zoom + (key === "plus" ? 0.1 : -0.1));
}
dialog.addEventListener("close", () => {
  if (!s || s.empty || dialog.open) return;
  const review = $('#rail [data-act="page:Changes"]');
  const count =
    Object.keys(s.pending).length +
    draftLinks().length +
    proposalLinks().length;
  review.outerHTML = railButton(
    "page:Changes",
    ...pages.Changes,
    page === "Changes",
    count,
  );
  if (page === "Changes") {
    const focus = document.activeElement?.dataset.act;
    main.innerHTML = section();
    if (focus)
      main
        .querySelector('[data-act="' + CSS.escape(focus) + '"]')
        ?.focus({ preventScroll: true });
  }
  paint();
});
function mobileNavigation(open) {
  root.classList.toggle("menuOpen", open);
  $("header").inert = main.inert = open;
  (open ? $('#rail [data-act="collapse"]') : $(".mobileMenu"))?.focus();
}
narrow.addEventListener("change", () => {
  mobileNavigation(false);
  if (s) {
    renderRail();
    paint();
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && root.classList.contains("menuOpen"))
    mobileNavigation(false);
});
document.addEventListener("click", async (e) => {
  const a = e.target.closest("[data-act]")?.dataset.act;
  if (!a) return;
  const key = a.split(":")[0];
  if (narrow.matches && e.target.closest("#rail")) mobileNavigation(false);
  try {
    if (
      [
        "page",
        "switch",
        "refresh",
        "new",
        "import",
        "ask",
        "removeProject",
        "restartProject",
        "readd",
      ].includes(key)
    ) {
      if (!checkpointProcess())
        return toast("Save your process before leaving.");
      if (!checkpointTeam())
        return toast("Review team changes before leaving.");
      if (key === "page" && editing) closeEditor();
    }
    if (key === "page") dialog.close();
    await act(a);
  } catch (err) {
    if (dialog.open && $("#error")) $("#error").textContent = err.message;
    else toast(err.message);
  }
});
window.addEventListener("beforeunload", (e) => {
  if (
    s &&
    (importInMemory ||
      unsavedChats.size ||
      !checkpointTeam() ||
      !checkpointProcess())
  ) {
    e.preventDefault();
    e.returnValue = true;
  }
});
async function sync() {
  if (
    studio ||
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
    if (!s) {
      main.innerHTML = block(
        "Couldn’t open Tenet",
        esc(err.message),
        '<button id="retry">Try again</button>',
      );
      $("#retry").onclick = sync;
    } else toast(err.message);
  } finally {
    pendingRequest = false;
  }
}
bindCanvas();
window.addEventListener("resize", () => {
  if ($("#world")) fit();
  else positionEditor();
});
api("catalog")
  .then((data) => (models = data))
  .catch(() => toast("Catalog unavailable. Manual entry is available."))
  .finally(sync);
setInterval(sync, 5000);
