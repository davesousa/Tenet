function guideChanges(before, after) {
  const summary = [];
  for (const [key, label] of [
    ["flow", "Step"],
    ["team", "Role"],
    ["rules", "Rule"],
  ]) {
    const title = (n) => n.title || n.name || n.text;
    const old = before[key],
      fresh = after[key],
      remaining = new Set(old.map((n, j) => j));
    const pairs = fresh.map((n) => {
      const j = old.findIndex(
        (o, k) => remaining.has(k) && title(n) === title(o),
      );
      remaining.delete(j);
      return j;
    });
    fresh.forEach((n, i) => {
      const j = pairs[i];
      if (j < 0 || JSON.stringify(n) !== JSON.stringify(old[j]))
        summary.push({
          key,
          label,
          index: i,
          title: title(n),
          kind: j < 0 ? "Added" : "Updated",
        });
    });
    remaining.forEach((j) =>
      summary.push({
        key,
        label,
        index: -1,
        title: title(old[j]),
        kind: "Removed",
      }),
    );
  }
  return summary;
}
function changeSummary(w) {
  if (!w.applied) return "";
  return (
    '<details open class="applied"><summary>Applied to draft · ' +
    w.applied.files.length +
    (w.applied.files.length === 1 ? " file" : " files") +
    "</summary><p>" +
    esc(w.applied.files.join(", ")) +
    "</p>" +
    w.applied.nodes
      .map(
        (n) =>
          '<div class="change' +
          n.kind +
          '">' +
          n.kind +
          " · " +
          n.label +
          " · " +
          esc(n.title) +
          "</div>",
      )
      .join("") +
    "<small>Original folder unchanged</small></details>"
  );
}
const guideKeys = ["", "flow", "team", "rules"];
function currentItems() {
  const { step, p, preview } = wizard;
  if (step === 4) return ["docs/PRD.md", ...p.references];
  if (step === 5) return Object.keys(preview);
  return p[guideKeys[step]];
}
function focusName() {
  const { step, at } = wizard,
    n = currentItems()[at];
  return step === 1
    ? "Step " + (at + 1) + " · " + n.title
    : step === 2
      ? n.name
      : step === 3
        ? n
          ? "Rule " + (at + 1) + " · " + n.scope
          : "Project rules"
        : n;
}
function actionChip(key, label, ic = "", cls = "") {
  return (
    '<button type="button" data-guide="' +
    esc(key) +
    '" class="' +
    cls +
    '">' +
    (ic ? icon(ic) : "") +
    esc(label) +
    "</button>"
  );
}
function guideMap(nodes = currentItems(), at = wizard.at, original = false) {
  const { step } = wizard;
  if (step > 2)
    return (
      nodes
        .map((r, j) =>
          actionChip(
            "pick:" + j,
            step === 3 ? j + 1 + ". " + r.text : r,
            step === 3 ? "list-checks" : "file-text",
            at === j ? "chosen" : "",
          ),
        )
        .join("") || "<p>No rules yet.</p>"
    );
  const team = step === 2,
    depth = nodes.map(() => 0),
    edges = [];
  nodes.forEach((n, j) => {
    if (team) {
      let a = n;
      for (let k = 0; a?.parent && k < nodes.length; k++) {
        const parent = nodes.findIndex((t) => t.id === a.parent);
        if (parent < 0) break;
        if (!k) edges.push([parent, j, ""]);
        depth[j]++;
        a = nodes[parent];
      }
    } else
      n.routes.forEach((r) => {
        const target = r.to - 1;
        if (target > j) depth[target] = Math.max(depth[target], depth[j] + 1);
        edges.push([j, target, r.when]);
      });
  });
  const rows = depth.map((d) => depth.filter((v) => d === v).length),
    cols = Math.max(...rows);
  const width = cols * 236 + 48,
    height = (Math.max(...depth) + 1) * 125 + 30;
  const pos = depth.map((d, j) => [
    24 +
      118 * (cols - rows[j]) +
      236 * depth.slice(0, j).filter((v) => v === d).length,
    24 + d * 125,
  ]);
  const lines = edges
    .map(([from, to, when], k) => {
      const [x, y] = pos[from],
        [u, v] = pos[to],
        mid = (y + 80 + v) / 2,
        side = width - 10 - (k % 5) * 5;
      const path =
        v - y === 125
          ? "M" +
            (x + 105) +
            " " +
            (y + 80) +
            " C" +
            (x + 105) +
            " " +
            mid +
            " " +
            (u + 105) +
            " " +
            mid +
            " " +
            (u + 105) +
            " " +
            (v - 5)
          : "M" +
            (x + 210) +
            " " +
            (y + 54) +
            " H" +
            side +
            " V" +
            (v + 24) +
            " H" +
            (u + 215);
      return (
        '<path d="' +
        path +
        '" marker-end="url(#guideTip)"><title>' +
        esc(when) +
        "</title></path>"
      );
    })
    .join("");
  return (
    '<div class="guidePaper" style="width:' +
    width +
    "px;height:" +
    height +
    'px"><svg width="' +
    width +
    '" height="' +
    height +
    '" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><defs><marker id="guideTip" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto"><polygon points="0,0 5,3 0,6" fill="currentColor"/></marker></defs>' +
    lines +
    "</svg>" +
    nodes
      .map(
        (n, j) =>
          '<button type="button" data-guide="pick:' +
          j +
          '" class="gNode ' +
          (at === j ? "chosen" : "") +
          '" style="left:' +
          pos[j][0] +
          "px;top:" +
          pos[j][1] +
          'px">' +
          (team ? avatar(n) : "<b>" + String(j + 1).padStart(2, "0") + "</b>") +
          "<div><strong>" +
          esc(team ? n.name : n.title) +
          "</strong><small>" +
          esc(
            team
              ? n.parent
                ? "Reports to " + nodes.find((t) => t.id === n.parent)?.name
                : original
                  ? "No manager listed"
                  : "Root · Active chat"
              : (n.owner ? n.owner + " · " : "") +
                  (n.routes.length
                    ? "→ " + n.routes.map((r) => r.to).join(", ")
                    : original
                      ? "No next step listed"
                      : "Finish"),
          ) +
          "</small></div></button>",
      )
      .join("") +
    "</div>"
  );
}
function guideEditor() {
  const { step, at, p, preview } = wizard,
    n = currentItems()[at];
  const remove = actionChip("remove", "Remove from draft", "trash-2", "danger");
  if (step === 5 && wizard.reset)
    return (
      '<div class="copySummary"><strong>Preview of proposed documents</strong><p>Compare with disk to see all changes before saving to ' +
      esc(wizard.path) +
      ".</p></div>" +
      markdown(preview[n])
    );
  if (step === 5)
    return (
      '<div class="copySummary"><strong>Preview of the new copy</strong><p>' +
      Object.keys(preview).length +
      " files to review, including any revised references. Creating the copy also includes regular files and local configuration. Originals go into the archive. Saves stay in the copy until you connect a live folder.</p>" +
      '<label><input type="checkbox" id="reviewLive"> Review linking the original folder after import</label><small>Compare files before writing to the live project.</small></div>' +
      markdown(preview[n])
    );
  if (step === 4)
    return at
      ? (wizard.edits?.[n] != null
          ? "<p>Revised reference · Draft</p>"
          : "<p>Unchanged reference</p>") +
          (wizard.include.includes(n)
            ? "<p>Included in guide context</p>"
            : actionChip(
                "include:" + wizard.scan.docs.findIndex((d) => d.file === n),
                "Include in next question",
                "plus",
              )) +
          '<pre id="sourceBody">Loading reference…</pre>'
      : field("prd", "Product brief · Markdown", p.prd, "area", 'class="tall"');
  if (!n) return "<p>Add a scoped rule or ask the guide for suggestions.</p>";
  if (step === 3)
    return (
      field("scope", "Scope", n.scope) +
      field("text", "Rule", n.text, "area") +
      field("why", "Reason or source", n.why, "area") +
      remove
    );
  if (step === 2)
    return (
      field("name", "Role", n.name) +
      (n.parent
        ? select(
            "parent",
            "Reports to",
            p.team
              .filter((a) => {
                let parent = a;
                for (let k = 0; parent && k < p.team.length; k++) {
                  if (parent === n) return false;
                  parent = p.team.find((role) => role.id === parent.parent);
                }
                return true;
              })
              .map((a) => [a.id, a.name]),
            n.parent,
          )
        : "<p>Root · Inherits the active chat</p>") +
      field(
        "prompt",
        "Default instructions",
        n.prompt,
        "area",
        'class="tall"',
      ) +
      (n.parent ? remove : "")
    );
  return (
    field("title", "Step", n.title) +
    field("owner", "Owner", n.owner) +
    field("detail", "Instructions", n.detail, "area") +
    "<h3>Next steps</h3>" +
    n.routes
      .map(
        (r, j) =>
          '<div data-route="' +
          j +
          '">' +
          field("when", "When", r.when || "Next") +
          '<div class="pair">' +
          select(
            "to",
            "Go to",
            p.flow.flatMap((t, k) =>
              k === at ? [] : [[k + 1, k + 1 + ". " + t.title]],
            ),
            r.to,
          ) +
          actionChip("unlink:" + j, "Unlink", "x") +
          "</div></div>",
      )
      .join("") +
    (n.routes.length ? "" : "<p>This path ends here.</p>") +
    (p.flow.length > 1
      ? actionChip("link", "Add connection", "plus") + remove
      : "")
  );
}
function guidePage() {
  const w = wizard,
    i = w.step;
  w.at = Math.max(0, Math.min(w.at || 0, currentItems().length - 1));
  const issues = checkPaths(w.p.flow);
  return (
    '<div class="guidePanels" role="group" aria-label="Workspace pane">' +
    [
      ["map", i > 2 ? "List" : "Map"],
      ["edit", i === 5 ? "Preview" : "Edit"],
      ["chat", w.proposal ? "Proposal" : "Ask AI"],
    ]
      .map(([pane, label]) => actionChip("pane:" + pane, label))
      .join("") +
    '</div><div class="guideGrid"><div class="gLeft"><div class="gBar"><strong>' +
    phases[i] +
    " · " +
    currentItems().length +
    "</strong>" +
    (i < 4
      ? actionChip("add", ["", "Add step", "Add role", "Add rule"][i], "plus")
      : "") +
    "</div>" +
    (i === 2
      ? '<div class="teamOrigin"><span>' +
        esc(
          w.teamNote
            ? "At import · " + w.teamNote
            : "Only active AI agents belong here. Keep people and occasional helpers off the map.",
        ) +
        "</span>" +
        (w.p.team.length > 1 && !w.proposal && !w.guideJob
          ? actionChip("solo", "Draft solo setup with AI")
          : "") +
        "</div>"
      : "") +
    '<div class="gMap ' +
    (i < 3 ? "dots" : "gList") +
    '">' +
    guideMap() +
    "</div>" +
    changeSummary(w) +
    (issues.length
      ? "<details open><summary>" +
        issues.length +
        " path checks</summary>" +
        findings(issues) +
        "</details>"
      : "") +
    "<details><summary>Initial audit · " +
    w.findings.length +
    " findings</summary>" +
    markdown(w.summary) +
    w.findings
      .map(
        (item, j) =>
          findings([item]) +
          actionChip("finding:" + j, "Discuss finding", "sparkles"),
      )
      .join("") +
    "</details>" +
    (i === 5
      ? (w.reset
          ? "<details><summary>Document choices</summary><pre>"
          : "<details><summary>Working copy & archive</summary><p>Original Markdown is preserved in .agentswarm-archive/originals. Includes regular files and local configuration. Excludes Git history, links and skipped folders.</p><pre>") +
        esc(
          Object.entries(w.modes)
            .map(([f, m]) => m + " · " + f)
            .join("\n"),
        ) +
        "</pre></details>"
      : "") +
    '</div><div class="gEditor">' +
    (w.proposal
      ? actionChip(
          "showDiff",
          "Review AI proposal to unlock editing",
          "file-diff",
          "jumpDiff",
        )
      : "") +
    "<small>" +
    esc(focusName()) +
    "</small>" +
    guideEditor() +
    '</div><div class="gChat"></div></div>'
  );
}
function paintChat() {
  const w = wizard,
    box = $(".gChat"),
    proposal = w.proposal;
  const last = w.history?.at(-1);
  const recommended =
    last?.recommendation ||
    (last?.answer && /my recommendation|would you like me to/i.test(last.answer)
      ? "Prepare the recommended changes from your last response."
      : "");
  const ready =
    recommended &&
    !proposal &&
    !w.guideJob &&
    !w.failed &&
    last.focus === focusName();
  box.innerHTML =
    '<div class="gBar"><strong>' +
    icon("sparkles") +
    ' Project guide</strong><small>Astra 6.3 · High</small></div><div class="gLog" role="log" aria-label="Guide conversation">' +
    (w.history || [])
      .map(
        (m) =>
          '<div class="gMessage"><small>' +
          esc(m.focus) +
          "</small><p>" +
          esc(m.question) +
          "</p>" +
          markdown(m.answer) +
          "</div>",
      )
      .join("") +
    (w.search
      ? "<details " +
        (w.search.matches.some((m) => m.excluded) ? "open" : "") +
        "><summary>Remaining mentions · " +
        w.search.matches.length +
        " files</summary><p>Local keyword check for " +
        esc(w.search.terms.join(", ")) +
        " in " +
        (proposal ? "the proposal" : "the draft") +
        " and retained files.</p>" +
        w.search.matches
          .map(
            (m) =>
              "<p>" +
              esc(m.file) +
              " · lines " +
              m.lines.join(", ") +
              (m.excluded
                ? actionChip(
                    "include:" +
                      w.scan.docs.findIndex((d) => d.file === m.file),
                    "Include in next question",
                    "plus",
                  )
                : "") +
              "</p>",
          )
          .join("") +
        "</details>"
      : "") +
    (proposal
      ? '<div class="gProposal" tabindex="-1"><strong>AI proposal · ' +
        Object.keys(proposal.changes).length +
        " files</strong><p>Compare the changes below. Applying updates only this draft. You can undo until your next manual edit.</p>" +
        Object.entries(proposal.changes)
          .map(
            ([f, d]) =>
              "<details><summary>" +
              esc(f) +
              "</summary>" +
              diff(d, "Current draft", "AI proposal") +
              "</details>",
          )
          .join("") +
        '<div class="pair">' +
        actionChip("apply", "Apply to draft", "check", "primary") +
        actionChip("drop", "Discard") +
        "</div></div>"
      : "") +
    (w.guideJob
      ? '<div class="gMessage"><small>You</small><p>' +
        esc(w.question) +
        "</p></div>" +
        workBubble("Preparing a reply…")
      : "") +
    '</div><div class="gCompose">' +
    (ready
      ? '<div class="nextAction">' +
        actionChip(
          "prepare",
          "Prepare recommended changes",
          "sparkles",
          "primary",
        ) +
        "<small>Preview first. Only Apply to draft changes your draft.</small></div>"
      : "") +
    (w.failed ? '<p class="warn">' + esc(w.failed) + "</p>" : "") +
    (proposal
      ? actionChip(
          "showDiff",
          "Review proposed edits · " +
            Object.keys(proposal.changes).length +
            " files",
          "file-diff",
          "jumpDiff",
        )
      : "") +
    "<small>Discussing · " +
    esc(focusName()) +
    '</small><div class="pair">' +
    (ready || proposal || w.guideJob
      ? ""
      : actionChip("explain", "Explain & trace") +
        actionChip("clean", "Ask about removal")) +
    '</div><textarea id="question" aria-label="Message to the project guide" placeholder="' +
    (proposal
      ? "What should change in this proposal?"
      : "Ask a question or describe a change…") +
    '">' +
    esc(w.guideJob ? "" : w.question) +
    '</textarea><div class="gBar"><small>Draft, audit, chat & selected sources</small>' +
    actionChip(
      "ask",
      w.failed ? "Retry" : proposal ? "Revise" : ready ? "Discuss" : "Send",
      "arrow-up",
      "ask",
    ) +
    '</div><div role="status" id="guideStatus"></div></div>';
  paint();
  const log = $(".gLog");
  log.scrollTop = log.scrollHeight;
}

let guidePane = "map";
// Replacing the whole proposal starts a fresh set of manual edit histories.
const importHistories = new WeakMap();
function wireGuide(form) {
  const w = wizard,
    i = w.step,
    at = w.at,
    n = currentItems()[at];
  if (w.proposal)
    form
      .querySelectorAll(
        ".gEditor input,.gEditor textarea,.gEditor select,.gEditor button:not([data-guide^=include],[data-guide=showDiff]),[data-guide=add]",
      )
      .forEach((el) => (el.disabled = true));
  const error = (msg) => (form.querySelector("#error").textContent = msg);
  const redraw = () => importStep(i);
  const section = i === 4 ? "prd" : guideKeys[i];
  let edits;
  function refreshEdits() {
    if (!edits) return;
    form.querySelector("[data-guide=manualUndo]").disabled = !edits.past.length;
    form.querySelector("[data-guide=manualRedo]").disabled =
      !edits.future.length;
  }
  if (section && !w.guideJob && !w.proposal) {
    if (!importHistories.has(w.p)) importHistories.set(w.p, {});
    const histories = importHistories.get(w.p);
    edits = histories[section] ??= {
      past: [],
      future: [],
      current: { value: structuredClone(w.p[section]), at },
    };
    edits.current.at = at;
    form
      .querySelector(".comparisonBar")
      .insertAdjacentHTML(
        "beforeend",
        '<div class="manualEdits"><button type="button" data-guide="manualUndo" aria-label="Undo edit" title="Undo edit">' +
          icon("undo-2") +
          '</button><button type="button" data-guide="manualRedo" aria-label="Redo edit" title="Redo edit">' +
          icon("redo-2") +
          "</button></div>",
      );
    refreshEdits();
    paint();
  }
  function activatePane(pane) {
    guidePane = pane;
    form.querySelector(".guideGrid").dataset.pane = pane;
    form
      .querySelectorAll("[data-guide^='pane:']")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          button.dataset.guide === "pane:" + pane,
        ),
      );
    if (pane === "map")
      form
        .querySelector(".gMap .chosen")
        ?.scrollIntoView({ block: "nearest", inline: "center" });
  }
  activatePane(guidePane);
  form.addEventListener(
    "invalid",
    (event) => {
      if (event.target.closest(".gEditor")) activatePane("edit");
    },
    true,
  );
  function compose(question) {
    activatePane("chat");
    w.question = [w.question?.trim(), question].filter(Boolean).join("\n\n");
    $("#question").value = w.question;
    saveWizard();
    $("#question").focus();
  }
  paintChat();
  if (w.guideJob) followGuide(form, w, false).catch((e) => error(e.message));
  for (const node of w.applied?.nodes || []) {
    if (node.key !== guideKeys[i] || node.index < 0) continue;
    const target = form.querySelector('[data-guide="pick:' + node.index + '"]');
    if (target) {
      target.classList.add("change" + node.kind);
      target.insertAdjacentHTML("beforeend", "<em>" + node.kind + "</em>");
    }
  }
  $(".gMap .chosen")?.scrollIntoView({ block: "nearest", inline: "center" });
  if ($("#sourceBody")) {
    const box = $("#sourceBody");
    if (w.edits?.[n] != null) box.textContent = w.edits[n];
    else
      api("readSource", { ...importRequest(), file: n })
        .then((r) => (box.textContent = r.body))
        .catch((e) => (box.textContent = e.message));
  }
  function changed(input) {
    if (edits) {
      appendSnapshot(edits, { value: w.p[section], at: w.at }, input);
      refreshEdits();
    }
    delete w.applied;
    delete w.proposal;
    delete w.search;
    delete w.undo;
    form.querySelector(".applied")?.remove();
    saveWizard();
  }
  form.oninput = (e) => {
    const el = e.target,
      k = el.name;
    if (el.id === "question") {
      w.question = el.value;
      saveWizard();
      return;
    }
    if (!k) return;
    if (i === 4) w.p.prd = el.value;
    else if (k === "when" || k === "to")
      n.routes[el.closest("[data-route]").dataset.route][k] =
        k === "to" ? Number(el.value) : el.value;
    else n[k] = el.value;
    changed(el);
    $(".gMap").innerHTML = guideMap();
    $(".gEditor small").textContent = focusName();
    paintChat();
    form.querySelector('[data-guide="undo"]')?.remove();
  };
  const editor = form.querySelector(".gEditor");
  const quote = actionChip(
    "quote",
    "Ask about selection",
    "sparkles",
    "quoteText",
  );
  editor.querySelector("small").insertAdjacentHTML("afterend", quote);
  const askSelection = editor.querySelector(".quoteText");
  askSelection.hidden = true;
  let passage = "";
  function captureSelection() {
    const el = document.activeElement;
    const selection = window.getSelection();
    passage = (
      editor.contains(el) && el.selectionStart != null
        ? el.value.slice(el.selectionStart, el.selectionEnd)
        : editor.contains(selection.anchorNode)
          ? selection.toString()
          : ""
    )
      .trim()
      .slice(0, 3000);
    askSelection.hidden = !passage;
  }
  editor.addEventListener("select", captureSelection);
  editor.addEventListener("mouseup", (e) => {
    if (!e.target.closest("button")) captureSelection();
  });
  form.onkeydown = (e) => {
    if (
      edits &&
      !w.guideJob &&
      !e.isComposing &&
      !e.altKey &&
      (e.ctrlKey || e.metaKey) &&
      /^[zy]$/i.test(e.key) &&
      !form.classList.contains("readingOriginal") &&
      !e.target.closest(".gChat")
    ) {
      e.preventDefault();
      form
        .querySelector(
          e.shiftKey || e.key.toLowerCase() === "y"
            ? "[data-guide=manualRedo]"
            : "[data-guide=manualUndo]",
        )
        .click();
      return;
    }
    if (
      e.target.id === "question" &&
      e.key === "Enter" &&
      !e.shiftKey &&
      !e.isComposing
    ) {
      e.preventDefault();
      form.querySelector('[data-guide="ask"]').click();
    }
  };
  form.addEventListener("click", async (e) => {
    const key = e.target.closest("[data-guide]")?.dataset.guide;
    if (!key) return;
    const [action, arg] = key.split(":");
    error("");
    try {
      if (action === "manualUndo" || action === "manualRedo") {
        const undo = action === "manualUndo";
        const from = undo ? edits.past : edits.future;
        if (!from.length || w.guideJob || w.proposal) return;
        (undo ? edits.future : edits.past).push(edits.current);
        edits.current = from.pop();
        edits.field = null;
        w.p[section] = structuredClone(edits.current.value);
        w.at = edits.current.at;
        return redraw();
      }
      if (action === "pane") return activatePane(arg);
      if (action === "showDiff") {
        activatePane("chat");
        $(".gProposal").focus({ preventScroll: true });
        $(".gProposal").scrollIntoView({ block: "nearest" });
        return;
      }
      if (action === "quote") {
        compose(
          "What does this passage mean, and where does it come from? “" +
            passage +
            "”",
        );
        return;
      }
      if (action === "pick") {
        w.at = +arg;
        guidePane = "edit";
        redraw();
        const target =
          dialog.querySelector(".gEditor :is(input,textarea,button):enabled") ||
          dialog.querySelector(".gEditor");
        if (!target.matches("input,textarea,button")) target.tabIndex = -1;
        target.focus({ preventScroll: true });
        return;
      }
      if (action === "phase") {
        return await goPhase(+arg);
      }
      if (action === "finding") {
        compose(
          "Explain this initial audit finding and trace its sources. Does it still apply to the current draft? " +
            w.findings[arg].problem,
        );
        return;
      }
      if (action === "explain" || action === "clean") {
        compose(
          action === "explain"
            ? "What does this mean in plain English? Where did it come from, when does it apply and do we need it?"
            : "Propose removing this requirement everywhere it applies. Reconnect the process, update related instructions and references, and preserve unrelated requirements.",
        );
        return;
      }
      if (action === "include") {
        const file = w.scan.docs[arg].file;
        if (!w.include.includes(file)) w.include.push(file);
        const hit = w.search?.matches.find((m) => m.file === file);
        if (hit) hit.excluded = false;
        compose(
          hit
            ? "Check " +
                file +
                " too and update the previous recommendation across all affected documents."
            : "Explain " + file + " and check how it aligns with the project.",
        );
        redraw();
        return;
      }
      if (action === "solo") {
        if (w.guideJob || w.proposal) return;
        const pending = $("#question").value.trim();
        compose(
          "Propose a solo setup with exactly one AI role named Agent. Keep human decision makers outside the team. Remove standing assignments for historical and occasional helpers. Align the process, role instructions, rules and related documents. Keep human approvals intact and show the changes for review.",
        );
        if (pending) return;
      }
      if (action === "prepare") {
        const last = w.history.at(-1),
          extra = $("#question").value.trim();
        $("#question").value =
          "Prepare the recommended changes for review. " +
          (last.recommendation || last.answer) +
          " Preserve unrelated requirements and update related documents." +
          (extra ? " Additional feedback: " + extra : "");
      }
      if (action === "ask" || action === "prepare" || action === "solo") {
        const question = $("#question").value.trim();
        if (i === 4 && at && !w.include.includes(n))
          throw Error(
            "Include this reference before asking the guide about it.",
          );
        if (!question) return $("#question").focus();
        if (w.guideJob) return;
        delete w.failed;
        w.guideJob = crypto.randomUUID();
        w.question = question;
        saveWizard();
        paintChat();
        return await followGuide(form, w, true);
      }
      if (action === "drop") {
        delete w.proposal;
        delete w.search;
        saveWizard();
        return redraw();
      }
      if (action === "apply" || action === "undo") {
        const next = action === "apply" ? w.proposal : w.undo;
        let preview;
        if (i === 5) {
          form.inert = true;
          try {
            preview = await previewWizard(next);
          } finally {
            form.inert = false;
          }
        }
        if (!form.isConnected || !dialog.open || wizard !== w) return;
        if (action === "apply") w.undo = { p: w.p, edits: w.edits || {} };
        else {
          delete w.undo;
          delete w.search;
        }
        if (action === "apply")
          w.applied = {
            files: Object.keys(next.changes),
            nodes: guideChanges(w.p, next.p),
          };
        else delete w.applied;
        w.p = next.p;
        w.edits = next.edits;
        delete w.proposal;
        (w.history ??= []).push({
          focus: "Draft",
          question: action === "apply" ? "Applied to draft" : "Undid edits",
          answer:
            action === "apply"
              ? Object.keys(next.changes).join(", ")
              : "Restored the previous draft.",
        });
        if (preview) w.preview = preview;
        guidePane = "edit";
        return redraw();
      }
      const list = currentItems();
      if (action === "remove") {
        if (
          !confirm(
            "Remove " +
              focusName() +
              " from the draft only? For related changes, use Ask about removal in the guide.",
          )
        )
          return;
        list.splice(at, 1);
        if (i === 1) {
          const bypass = n.routes.length === 1 ? n.routes[0].to : null;
          list.forEach((t, j) => {
            t.routes = t.routes.flatMap((r) => {
              const dest = r.to === at + 1 ? bypass : r.to;
              const to = dest > at + 1 ? dest - 1 : dest;
              return !dest || to === j + 1 ? [] : [{ ...r, to }];
            });
          });
        }
        if (i === 2)
          list.forEach((a) => {
            if (a.parent === n.id) a.parent = n.parent;
          });
      } else if (action === "add") {
        guidePane = "edit";
        if (i === 1) {
          list.push({
            title: "New step",
            owner: n.owner,
            detail: "",
            routes: n.routes,
          });
          n.routes = [{ when: "Next", to: list.length }];
        }
        if (i === 2)
          list.push({
            id: crypto.randomUUID(),
            name: "New role",
            prompt: "",
            parent: n.id,
            color: list.length % 7,
            harness: "Inherit",
            model: "Inherit",
            thinking: "Inherit",
          });
        if (i === 3) list.push({ scope: "Project", text: "", why: "" });
        w.at = list.length - 1;
      } else if (action === "link")
        n.routes.push({
          when: "Next",
          to: at === list.length - 1 ? 1 : at + 2,
        });
      else if (action === "unlink") n.routes.splice(+arg, 1);
      else return;
      changed();
      redraw();
    } catch (err) {
      error(err.message);
    }
  });
}
function previewWizard(draft = wizard) {
  return api("preview", {
    ...importRequest(),
    p: draft.p,
    edits: draft.edits,
  });
}
async function goPhase(step) {
  if (step === 5) {
    const form = dialog.querySelector("form");
    form.inert = true;
    try {
      const preview = await previewWizard();
      if (!form.isConnected || !dialog.open) return;
      wizard.preview = preview;
    } finally {
      form.inert = false;
    }
  }
  guidePane = step === 5 ? "edit" : "map";
  if (step !== wizard.step) wizard.at = 0;
  importStep(step);
}
async function followGuide(form, w, launch) {
  const job = w.guideJob,
    question = w.question,
    focus = focusName();
  const status = form.querySelector("#guideStatus");
  const progress = form.querySelector(".waiting").lastChild;
  form
    .querySelectorAll("input,textarea,select,button:not([data-act=close])")
    .forEach((el) => (el.disabled = true));
  status.textContent =
    "Tracing sources… You can save and close while the guide works.";
  while (wizard === w && form.isConnected && dialog.open) {
    let state;
    try {
      state = launch
        ? await api("startImport", {
            ...importRequest(),
            job,
            guide: true,
            p: w.p,
            edits: w.edits,
            question,
            focus,
            feedback: w.feedback,
            analysis: { summary: w.summary, findings: w.findings },
            history: w.history,
            pending: w.proposal?.changes,
          })
        : await api("importStatus", { job });
      progress.textContent = "Reviewing your request…";
      launch = false;
    } catch (e) {
      if (launch) {
        if (!form.isConnected || !dialog.open || wizard !== w) return;
        w.failed = e.message;
        delete w.guideJob;
        importStep(w.step);
        $("#error").textContent = e.message;
        return;
      }
      progress.textContent = "Reconnecting to the guide…";
    }
    if (!form.isConnected || wizard !== w || !dialog.open) return;
    if (!state || state.state === "running") {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      continue;
    }
    delete w.guideJob;
    if (state.state === "ready") {
      const r = state.result;
      (w.history ??= []).push({
        focus,
        question,
        answer: r.answer,
        recommendation: r.recommendation,
      });
      w.question = "";
      if (Object.keys(r.changes).length)
        w.proposal = { p: r.p, edits: r.edits, changes: r.changes };
      if (!w.proposal || Object.keys(r.changes).length)
        w.search = { terms: r.terms, matches: r.matches };
    }
    if (state.state !== "ready") w.failed = state.message;
    importStep(w.step);
    if (state.state === "ready") {
      const log = $(".gLog"),
        last = log.querySelectorAll(".gMessage");
      log.scrollTop =
        last[last.length - 1].getBoundingClientRect().top -
        log.getBoundingClientRect().top +
        log.scrollTop;
    } else $("#error").textContent = state.message;
    api("forgetImport", { job }).catch(() => {});
    return;
  }
}
