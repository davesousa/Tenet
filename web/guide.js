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
function guideMap() {
  const { step, at } = wizard,
    nodes = currentItems();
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
        '" marker-end="url(#tip)"><title>' +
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
    '" fill="none" stroke="#9783d8" stroke-width="1.6"><defs><marker id="tip" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto"><polygon points="0,0 5,3 0,6" fill="#9783d8"/></marker></defs>' +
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
                : "Root · Active chat"
              : n.owner +
                  " · " +
                  (n.routes.length
                    ? "→ " + n.routes.map((r) => r.to).join(", ")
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
  if (step === 5) return markdown(preview[n]);
  if (step === 4)
    return at
      ? (wizard.include.includes(n)
          ? "<p>Included in guide context</p>"
          : actionChip(
              "include:" + wizard.scan.docs.findIndex((d) => d.file === n),
              "Include in next question",
              "plus",
            )) + '<pre id="sourceBody">Loading reference…</pre>'
      : field("prd", "Product brief · Markdown", p.prd, "area", 'class="tall"');
  if (!n) return "<p>Add a scoped rule or ask the guide for suggestions.</p>";
  if (step === 3)
    return (
      field("scope", "Scope", n.scope) +
      field("text", "Rule", n.text, "area", 'maxlength="249"') +
      field("why", "Reason or source", n.why, "area", 'maxlength="249"') +
      remove
    );
  if (step === 2)
    return (
      field("name", "Role", n.name) +
      (n.parent
        ? select(
            "parent",
            "Reports to",
            p.team.filter((a) => a !== n).map((a) => [a.id, a.name]),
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
          actionChip("unlink:" + j, "", "x") +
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
    '<div class="guideGrid"><div class="gLeft"><div class="gBar"><strong>' +
    phases[i] +
    " · " +
    currentItems().length +
    "</strong>" +
    (i < 4
      ? actionChip("add", ["", "Add step", "Add role", "Add rule"][i], "plus")
      : "") +
    '</div><div class="gMap ' +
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
      ? "<details><summary>Working copy & archive</summary><p>Original Markdown is preserved in .agentswarm-archive/originals. Includes regular files and local configuration. Excludes Git history, links and skipped folders.</p><pre>" +
        esc(
          Object.entries(w.modes)
            .map(([f, m]) => m + " · " + f)
            .join("\n"),
        ) +
        "</pre></details>"
      : "") +
    '</div><div class="gEditor"><small>' +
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
    ' Project guide</strong><small>Astra 6.3 · High</small></div><div class="gLog">' +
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
      ? '<div class="gProposal"><strong>Proposed edits · ' +
        Object.keys(proposal.changes).length +
        " files</strong><p>Open each file to compare. Apply or discard to resume manual edits.</p>" +
        Object.entries(proposal.changes)
          .map(
            ([f, d]) =>
              "<details><summary>" +
              esc(f) +
              "</summary>" +
              diff(d) +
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
        actionChip("clean", "Remove everywhere")) +
    '</div><textarea id="question" placeholder="' +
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

function wireGuide(form) {
  const w = wizard,
    i = w.step,
    at = w.at,
    n = currentItems()[at];
  if (w.proposal)
    form
      .querySelectorAll(
        ".gEditor input,.gEditor textarea,.gEditor select,.gEditor button:not([data-guide^=include]),[data-guide=add]",
      )
      .forEach((el) => (el.disabled = true));
  const error = (msg) => (form.querySelector("#error").textContent = msg);
  const redraw = () => importStep(i);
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
    if (w.edits?.[n]) box.textContent = w.edits[n];
    else
      api("readSource", { ...importRequest(), file: n })
        .then((r) => (box.textContent = r.body))
        .catch((e) => (box.textContent = e.message));
  }
  function changed() {
    delete w.applied;
    delete w.proposal;
    delete w.search;
    delete w.undo;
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
    changed();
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
    if (e.target.id === "question" && e.key === "Enter" && !e.shiftKey) {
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
      if (action === "showDiff") {
        $(".gProposal").scrollIntoView({ block: "nearest" });
        return;
      }
      if (action === "quote") {
        w.question =
          "What does this passage mean, and where does it come from? “" +
          passage +
          "”";
        $("#question").value = w.question;
        saveWizard();
        $("#question").focus();
        return;
      }
      if (action === "pick") {
        w.at = +arg;
        return redraw();
      }
      if (action === "phase") {
        return await goPhase(+arg);
      }
      if (action === "finding") {
        w.question =
          "Explain this initial audit finding and trace its sources. Does it still apply to the current draft? " +
          w.findings[arg].problem;
        $("#question").value = w.question;
        saveWizard();
        $("#question").focus();
        return;
      }
      if (action === "explain" || action === "clean") {
        w.question =
          action === "explain"
            ? "What does this mean in plain English? Where did it come from, when does it apply and do we need it?"
            : "Propose removing this requirement everywhere it applies. Reconnect the process, update related instructions and references, and preserve unrelated requirements.";
        $("#question").value = w.question;
        saveWizard();
        $("#question").focus();
        return;
      }
      if (action === "include") {
        const file = w.scan.docs[arg].file;
        if (!w.include.includes(file)) w.include.push(file);
        const hit = w.search?.matches.find((m) => m.file === file);
        if (hit) hit.excluded = false;
        w.question = hit
          ? "Check " +
            file +
            " too and update the previous recommendation across all affected documents."
          : "Explain " + file + " and check how it aligns with the project.";
        saveWizard();
        redraw();
        return;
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
      if (action === "ask" || action === "prepare") {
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
        if (i === 5) w.preview = await previewWizard();
        return redraw();
      }
      const list = currentItems();
      if (action === "remove") {
        if (
          !confirm(
            "Remove " +
              focusName() +
              " from the draft only? For related changes, use Remove everywhere in the guide.",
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
function previewWizard() {
  return api("preview", {
    ...importRequest(),
    p: wizard.p,
    edits: wizard.edits,
  });
}
async function goPhase(step) {
  if (step === 5) wizard.preview = await previewWizard();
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
