let processIndex = 0,
  draftSpec = null,
  studio = null;
const creatorKey = () => "tenet-creator-" + s.id;
let flowSaved = true;
const hasProcessDraft = () => !!localStorage.getItem(creatorKey());
function checkpointProcess() {
  if (!flowDraft && !studio) return true;
  try {
    const first = !hasProcessDraft();
    localStorage.setItem(
      creatorKey(),
      JSON.stringify({
        rev: studio?.rev ?? s.rev,
        index: processIndex,
        studio,
        flowDraft,
        draftSpec,
        flowReview,
        priorChart,
        activeStep,
        flowPositions,
        name: processSettings().name,
      }),
    );
    if (first) {
      renderRail();
      paint();
    }
    flowSaved = true;
  } catch {
    if (flowSaved)
      toast("Storage full. Keep this window open and review your draft.");
    flowSaved = false;
  }
  const status = $(".flowDraftStatus");
  if (status)
    status.textContent = flowSaved
      ? "Draft saved in browser"
      : "Unsaved · storage full";
  return flowSaved;
}
function rememberCreator() {
  return checkpointProcess();
}
function resumeCreator() {
  const saved = JSON.parse(localStorage.getItem(creatorKey()));
  if (!saved) return;
  if ((saved.rev ?? saved.studio?.rev) !== s.rev) {
    return modal(
      "Earlier process draft",
      "<p>The project changed since this draft was saved. Copy any useful work before discarding it. Current files stay unchanged.</p>" +
        dialogue(saved.studio?.history || []) +
        "<pre>" +
        esc(saved.studio?.question) +
        "</pre>" +
        "<pre>" +
        esc(
          JSON.stringify(
            {
              settings: saved.draftSpec || saved.studio?.spec,
              steps: saved.flowDraft,
            },
            null,
            2,
          ),
        ) +
        "</pre>",
      "Discard old draft",
      () => {
        localStorage.removeItem(creatorKey());
        renderRail();
        dialog.close();
        renderProcess();
      },
    );
  }
  studio = saved.studio;
  if (saved.flowDraft) {
    processIndex = saved.index ?? studio.index;
    draftSpec = saved.draftSpec;
    flowDraft = saved.flowDraft;
    flowReview = saved.flowReview || null;
    priorChart = saved.priorChart || null;
    flowPositions = saved.flowPositions || [];
    activeStep = saved.activeStep || 0;
    flowEditorOpen = true;
    dialog.close();
    renderProcess();
    focusStep();
  }
  if (!saved.flowDraft || studio?.job) {
    refreshProcessBar();
    interviewWindow();
  }
}
const specs = () =>
  s.p.workflows || [
    {
      name: "Project process",
      intent: "Balanced",
      use: "General project work",
      skip: "A more specific workflow applies",
      handoff: "Report the outcome",
      flow: s.flow,
    },
  ];
const selectedProcess = () => specs()[processIndex] || specs()[0];
const processSettings = () => draftSpec || selectedProcess();
const processLayoutKey = () =>
  "flow-" + s.id + (processIndex ? "-" + processIndex : "");
const workBubble = (text) =>
  '<div class="waiting" role="status"><span></span>' + esc(text) + "</div>";
function processBar() {
  const spec = processSettings(),
    saved = !flowDraft && !studio && hasProcessDraft();
  return (
    '<div class="flowTop">' +
    (flowDraft
      ? '<strong title="' + esc(spec.name) + '">' + esc(spec.name) + "</strong>"
      : btn("flowList", spec.name, "chevron-down", "flowPicker")) +
    (studio && !flowDraft
      ? btn("flowBuild", "Resume interview", "history")
      : saved
        ? btn("flowResume", "Resume draft", "history", "primary")
        : '<span class="flowState">' +
          (flowDraft ? "Draft" : processIndex ? "Specialist" : "Default") +
          "</span>") +
    "</div>"
  );
}
function refreshProcessBar() {
  const bar = $(".contextBar");
  if (bar) bar.innerHTML = processBar();
  paint();
}
function chooseProcess() {
  modal(
    "Project processes",
    "<p>Each process applies to its own work. The first handles requests without a more specific match.</p>" +
      specs()
        .map(
          (x, j) =>
            btn(
              "flowOpen:" + j,
              x.name +
                (j ? "" : " · Default") +
                (j === processIndex ? " · Viewing" : ""),
              "workflow",
              "project",
            ) +
            "<p>" +
            esc(x.intent + " · " + x.use) +
            "</p>",
        )
        .join("") +
      btn(
        "flowNew",
        studio ? "Resume creator" : "New process",
        "plus",
        "primary",
      ) +
      btn("flowTemplate", "Save current as template", "bookmark") +
      (processIndex
        ? btn("flowDelete", "Delete process", "trash-2", "danger")
        : ""),
  );
}
function processSetup(mode) {
  const fresh = mode === "new",
    settings = mode === "settings",
    spec = fresh
      ? { name: "", intent: "Balanced", use: "", skip: "", handoff: "" }
      : processSettings();
  const library = JSON.parse(localStorage.tenetProcesses || "[]");
  const methods = [
    ["ai", "Interview me with AI"],
    ["blank", "Start from scratch"],
    ["duplicate", "Duplicate selected process"],
    ...library.map((x, j) => ["template" + j, "Template · " + x.name]),
  ];
  const fields = ["name", "intent", "use", "skip", "handoff"];
  const priorities = [
    "Token efficiency",
    "Build speed",
    "Design quality",
    "Thorough testing",
  ];
  modal(
    settings ? "Intent and scope" : fresh ? "New process" : "Rebuild with AI",
    (fresh ? select("method", "Starting point", methods, "ai") : "") +
      field(
        "name",
        "Process name",
        spec.name,
        "input",
        'placeholder="Design review"',
      ) +
      '<label>Priorities · choose or type your own<input name="intent" required maxlength="500" value="' +
      esc(spec.intent) +
      '"></label><div class="choices">' +
      [...priorities, "Balanced"]
        .map(
          (x) =>
            '<button type="button" data-priority="' +
            x +
            '">' +
            x +
            "</button>",
        )
        .join("") +
      '</div><details class="weights"><summary>Adjust priority levels</summary>' +
      priorities
        .map(
          (x) =>
            "<label>" +
            x +
            '<input type="range" min="0" max="5" data-weight="' +
            x +
            '"><output></output></label>',
        )
        .join("") +
      "</details><p>Priorities guide tradeoffs for this process only. Zero leaves a priority unspecified.</p>" +
      ["use", "skip", "handoff"]
        .map(
          (k, i) =>
            "<label>" +
            ["Use when", "Skip when", "Completion and handoff"][i] +
            '<input maxlength="500" name="' +
            k +
            '" value="' +
            esc(spec[k]) +
            '" placeholder="' +
            (settings ? "Required" : "Optional · refine in the interview") +
            '" ' +
            (settings ? "required" : "") +
            "></label>",
        )
        .join("") +
      (settings
        ? ""
        : "<p>AI interviews use the six approved documents and your answers. The current process stays published until you review and save the new chart.</p>"),
    settings ? "Update draft" : fresh ? "Continue" : "Start interview",
    (data) => {
      const next = Object.fromEntries(fields.map((k) => [k, data[k].trim()]));
      if (!next.name || !next.intent) throw Error("Enter a name and intent.");
      if (
        specs().some(
          (x, j) =>
            (fresh || j !== processIndex) &&
            x.name.toLowerCase() === next.name.toLowerCase(),
        )
      )
        throw Error("Choose a unique name.");
      if (settings) {
        editFlow();
        draftSpec = next;
        if (studio) studio.spec = next;
        dialog.close();
        renderProcess();
        return;
      }
      const index = fresh ? specs().length : processIndex;
      if (data.method === "ai" || !fresh) {
        studio = { index, spec: next, mode, history: [], rev: s.rev };
        refreshProcessBar();
        return interviewWindow();
      }
      const source =
        data.method === "duplicate"
          ? selectedProcess()
          : data.method.startsWith("template")
            ? library[+data.method.slice(8)]
            : null;
      for (const k of ["use", "skip", "handoff"])
        next[k] ||=
          source?.[k] ||
          {
            use: next.name + " tasks",
            skip: "Outside this scope",
            handoff: "Report results",
          }[k];
      openDraft(
        index,
        next,
        source?.flow || [
          {
            title: "Define the outcome",
            owner: s.p.team.find((a) => !a.parent).name,
            detail: "",
            routes: [],
          },
        ],
      );
    },
  );
  const form = dialog.querySelector("form");
  const weights = [...form.querySelectorAll("[data-weight]")];
  const intent = form.elements.intent;
  function syncPriorities() {
    const parts = intent.value.split(", ");
    for (const slider of weights) {
      const value = parts.find(
        (t) =>
          t === slider.dataset.weight ||
          t.startsWith(slider.dataset.weight + " ("),
      );
      slider.value = value
        ? value.match(/[(]([1-5])[/]5[)]$/)?.[1] || "5"
        : "0";
      slider.nextElementSibling.value = slider.value + "/5";
    }
    form.querySelectorAll("[data-priority]").forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        parts.some(
          (v) =>
            v === b.dataset.priority || v.startsWith(b.dataset.priority + " ("),
        ),
      ),
    );
  }
  function customPriorities() {
    return intent.value
      .split(", ")
      .filter(
        (v) =>
          v &&
          v !== "Balanced" &&
          !priorities.some((x) => v === x || v.startsWith(x + " (")),
      );
  }
  weights.forEach(
    (slider) =>
      (slider.oninput = () => {
        intent.value =
          [
            ...customPriorities(),
            ...weights
              .filter((el) => +el.value)
              .map((el) => el.dataset.weight + " (" + el.value + "/5)"),
          ].join(", ") || "Balanced";
        syncPriorities();
      }),
  );
  syncPriorities();
  intent.oninput = syncPriorities;
  form.querySelectorAll("[data-priority]").forEach(
    (el) =>
      (el.onclick = () => {
        const key = el.dataset.priority;
        const parts = intent.value
          .split(", ")
          .filter((v) => v && v !== "Balanced");
        intent.value =
          key === "Balanced"
            ? "Balanced"
            : (el.getAttribute("aria-pressed") === "true"
                ? parts.filter((v) => v !== key && !v.startsWith(key + " ("))
                : [...parts, key]
              ).join(", ") || "Balanced";
        syncPriorities();
      }),
  );
  if (fresh)
    form.elements.method.onchange = () => {
      const v = form.elements.method.value,
        a =
          v === "duplicate"
            ? selectedProcess()
            : v.startsWith("template")
              ? library[+v.slice(8)]
              : spec;
      for (const k of fields) form.elements[k].value = a[k];
      syncPriorities();
      if (v === "duplicate") form.elements.name.value += " copy";
    };
}
function openDraft(index, spec, flow) {
  processIndex = index;
  draftSpec = spec;
  flowDraft = structuredClone(flow);
  flowEditorOpen = true;
  activeStep = 0;
  flowPositions = [];
  flowReview = null;
  dialog.close();
  renderProcess();
}
async function trackJob(box, request, action, done) {
  const job = request.job;
  let launch = !!action;
  const text = box.querySelector(".waiting").lastChild;
  const original = text.textContent;
  while (box.isConnected && dialog.open) {
    let state;
    try {
      state = launch
        ? await api(action, request)
        : await api("importStatus", { job: request.job });
      text.textContent = state.progress || original;
      launch = false;
    } catch (e) {
      if (!box.isConnected || !dialog.open) return;
      if (launch) return done({ state: "failed", message: e.message });
      box.querySelector(".waiting").lastChild.textContent = "Reconnecting…";
    }
    if (!box.isConnected || !dialog.open) return;
    if (state && state.state !== "running") {
      done(state);
      api("forgetImport", { job }).catch(() => {});
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
}
function enterToSend(box, send) {
  box.onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send();
    }
  };
}
function dialogue(turns) {
  return turns
    .map(
      (t) =>
        '<div class="talk"><small>' +
        esc(t.file || "You") +
        "</small><p>" +
        esc(t.question) +
        "</p>" +
        markdown(t.answer) +
        "</div>",
    )
    .join("");
}
function interviewWindow(launch = false) {
  const a = studio;
  rememberCreator();
  modal(
    "Process creator · " + a.spec.name,
    '<div class="conversation"><small>' +
      esc(a.spec.intent) +
      ' · Astra 6.3 High</small><div class="messages">' +
      "<p>What are you building, and what should this process help you accomplish? Describe how you like to work, or let me start with the project brief.</p>" +
      dialogue(a.history) +
      (a.job
        ? '<div class="talk"><p>' +
          esc(a.question) +
          "</p></div>" +
          workBubble(
            a.generate
              ? "Building your process map…"
              : "Reading the project and preparing a follow-up…",
          )
        : "") +
      '</div><p class="warn">' +
      esc(a.error || "") +
      '</p><textarea aria-label="Interview response" placeholder="Describe your goals, constraints or feedback…" ' +
      (a.job ? "disabled" : "") +
      ">" +
      esc(a.job ? "" : a.question || "") +
      '</textarea><div class="actions">' +
      btn("flowCancelStudio", "Cancel interview", "x") +
      '<div class="spacer"></div>' +
      btn("flowSend", "Continue interview", "arrow-up") +
      btn(
        "flowGenerate",
        flowDraft ? "Revise chart" : "Generate chart",
        "sparkles",
        "primary",
      ) +
      "</div></div>",
  );
  const box = $(".conversation"),
    log = box.querySelector(".messages"),
    input = box.querySelector("textarea");
  log.scrollTop = log.scrollHeight;
  input.focus();
  input.oninput = () => {
    a.question = input.value;
    rememberCreator();
  };
  enterToSend(input, () => sendInterview(false));
  if (!a.job) return;
  box.querySelectorAll("button").forEach((b) => (b.disabled = true));
  trackJob(
    box,
    {
      job: a.job,
      rev: a.rev,
      spec: a.spec,
      mode: a.mode,
      history: a.history,
      question: a.question,
      generate: a.generate,
      flow: flowDraft,
    },
    launch ? "interview" : "",
    (state) => {
      delete a.job;
      if (state.state === "failed") {
        a.error = state.message;
        return interviewWindow();
      }
      const result = state.result;
      a.history.push({ question: a.question, answer: result.answer });
      a.question = "";
      if (!a.generate) return interviewWindow();
      preserveChart();
      for (const k of ["use", "skip", "handoff"])
        a.spec[k] = result[k] || a.spec[k];
      openDraft(a.index, a.spec, result.flow);
    },
  );
}
function sendInterview(generate) {
  if (studio.job) return;
  studio.generate = generate;
  studio.error = "";
  studio.question =
    studio.question?.trim() ||
    (generate
      ? "Generate the chart from our conversation."
      : "Use the project context to ask the next question.");
  studio.job = crypto.randomUUID();
  interviewWindow(true);
}
function studioAction(key, id) {
  if (key === "flowResume") return resumeCreator();
  if (
    (key === "flowNew" || key === "flowBuild" || key === "flowSettings") &&
    !studio &&
    !flowDraft &&
    localStorage.getItem(creatorKey())
  )
    return resumeCreator();

  if (key === "flowNew")
    return studio ? interviewWindow() : processSetup("new");
  if (key === "flowSettings") return processSetup("settings");
  if (key === "flowBuild")
    return studio ? interviewWindow() : processSetup("rebuild");
  if (key === "flowSend" || key === "flowGenerate")
    return sendInterview(key === "flowGenerate");
  if (key === "flowCancelStudio") {
    if (
      !confirm(
        "End this interview and clear the conversation? Any chart draft will stay available.",
      )
    )
      return;
    localStorage.removeItem(creatorKey());
    studio = null;
    renderRail();
    dialog.close();
    return renderProcess();
  }
  if (key === "flowList") return chooseProcess();
  if (key === "flowOpen") {
    resetFlow();
    processIndex = +id;
    dialog.close();
    return renderProcess();
  }
  if (key === "flowTemplate") {
    const lib = JSON.parse(localStorage.tenetProcesses || "[]");
    localStorage.tenetProcesses = JSON.stringify([
      ...lib.filter((x) => x.name !== selectedProcess().name),
      selectedProcess(),
    ]);
    dialog.close();
    return toast("Process template saved in this browser");
  }
}

function rulesAudit(local) {
  const key = "tenet-rule-audit-" + s.id;
  const saved = JSON.parse(localStorage.getItem(key) || "{}");
  const refs = Object.keys(s.docs).filter((f) => !managedFiles.includes(f));
  saved.reports ??= [];
  const current = () => saved.reports[saved.active || 0];
  function persist() {
    try {
      localStorage.setItem(key, JSON.stringify(saved));
      return true;
    } catch {
      const error = dialog.querySelector("#error");
      if (error)
        error.textContent =
          "Browser storage is full. This review is only available in this window.";
      return false;
    }
  }
  function workspace() {
    auditWorkspace(saved, refs, persist, () => start(), workspace);
  }

  function start(message = "") {
    modal(
      "Audit rules",
      (current()
        ? btn("previousAudit", "Back to findings", "arrow-left", "flat") +
          "<p>Your current report and selections are saved. Running an audit creates a separate report.</p>"
        : "") +
        "<p>Compare " +
        s.p.rules.length +
        " approved rules with the team, processes, brief and handoff. Look for conflicts, duplicated effort, scope creep and ways to save time or tokens.</p>" +
        '<label>Optional focus<textarea name="focus" maxlength="1400" placeholder="Are routine fixes triggering a full build or an unnecessary review?">' +
        esc(saved.job ? saved.focus : (current()?.focus ?? saved.focus)) +
        "</textarea></label>" +
        (refs.length
          ? "<details><summary>Include reference documents · " +
            refs.length +
            "</summary>" +
            refs
              .map(
                (f, i) =>
                  '<label class="refChoice"><input type="checkbox" name="ref' +
                  i +
                  '" ' +
                  ((current()?.include ?? saved.include)?.includes(f)
                    ? "checked"
                    : "") +
                  ">" +
                  esc(f) +
                  "</label>",
              )
              .join("") +
            "</details>"
          : "") +
        "<details><summary>Local checks · no AI</summary><p>Broad or repeated wording and possible directives in other documents.</p>" +
        local +
        "</details>" +
        "<p>GPT-6.3 Astra High receives the six managed files, selected references, their pending differences and your focus. You review proposed edits first.</p>" +
        '<div class="warn">' +
        esc(message) +
        "</div>",
      current() ? "Run separate audit" : "Run AI audit",
      (data) => {
        saved.job = crypto.randomUUID();
        saved.focus = data.focus;
        saved.include = refs.filter((f, j) => data["ref" + j]);
        if (!persist()) {
          delete saved.job;
          return;
        }
        run(true);
      },
    );
    const back = dialog.querySelector("[data-act=previousAudit]");
    if (back) back.onclick = workspace;
    if (back)
      dialog.querySelector(".actions [data-act=close]").onclick = (event) => {
        event.stopPropagation();
        workspace();
      };
    dialog.querySelector("textarea").focus();
  }
  function run(launch) {
    modal(
      "Auditing rules",
      '<div id="ruleProgress">' +
        (saved.focus ? "<p>" + esc(saved.focus) + "</p>" : "") +
        workBubble("Checking for conflicts and unnecessary work…") +
        "<p>You can close this window. Open Audit rules again to resume.</p></div>",
    );
    trackJob(
      $("#ruleProgress"),
      { job: saved.job, focus: saved.focus, include: saved.include },
      launch ? "auditRules" : "",
      (state) => {
        delete saved.job;
        if (state.state === "failed") {
          persist();
          return start(state.message);
        }
        report(state.result);
      },
    );
  }
  function report(result) {
    saved.reports.unshift({
      result,
      focus: saved.focus,
      include: saved.include || [],
      selected: [],
      current: 0,
      time: Date.now(),
    });
    saved.active = 0;
    workspace();
  }
  if (saved.job) return run(false);
  if (current()) return workspace();
  start();
}

function auditWorkspace(saved, refs, persist, setup, reopen) {
  const report = saved.reports[saved.active || 0],
    { result, selected } = report,
    items = result.findings;
  const pending = "docs/RULES.md" in s.pending;
  const stale = result.rev !== s.rev;
  const locked = stale || pending || !!report.applied;
  // Offer a scoped template choice only when the finding concerns startup work.
  const startupFinding = (t) =>
    t.action === "discuss" &&
    s.startupOption &&
    !s.p.focusedHandoff &&
    (t.startup ??
      (/\bhandoff\b/i.test([t.fix, t.unavailable, t.source].join(" ")) &&
        /startup|onboard|milestone|linked files|initial|specialist|every request|planning|introduct/i.test(
          [t.title, t.problem, t.fix, t.unavailable].join(" "),
        )));
  const handoff = (t) => startupFinding(t) && !("HANDOFF.md" in s.pending);
  const ruleEdit = (t) => t.action === "edit" || t.action === "remove";
  const editable = (t) => ruleEdit(t) || handoff(t);
  function startupCard() {
    return (
      '<section class="auditStep"><strong>Suggested handoff for this project</strong><p>' +
      esc(s.startupOption) +
      "</p><small>Only the startup instructions change. Team settings, permission and tool warnings stay in place.</small></section>"
    );
  }
  const questionFor = (t) =>
    t.question?.trim() ||
    "Should I prepare the recommended change for “" +
      title(t) +
      "”, or is there an exception I should preserve?";
  const recommendation = (t) =>
    t.fix?.trim() ||
    t.replacement?.text ||
    (t.action === "remove"
      ? "Remove rule " + t.rule + " after reviewing its scope."
      : "Keep the current wording until you confirm the scope. Ask AI to draft the smallest change to " +
        (t.source || title(t)) +
        ".");
  function guide(t, chosen) {
    const savedTurn = report.chats?.[report.current]?.history.at(-1);
    if (savedTurn?.savedVersion)
      return (
        '<div class="auditNotice success">Saved ' +
        esc(savedTurn.review.file) +
        " in revision " +
        esc(savedTurn.savedVersion) +
        ". Run a fresh audit to check for remaining issues.</div>" +
        button("discuss", "View discussion", "messages-square")
      );
    if (locked && (handoff(t) || report.applied?.includes(report.current)))
      return report.applied?.includes(report.current) &&
        report.files?.includes("HANDOFF.md")
        ? "<p>Startup instructions were updated in HANDOFF.md. Open History to compare the saved version.</p>"
        : "";
    if (handoff(t))
      return (
        '<div class="auditStep"><strong>Next step · Limit startup work</strong><p>The extra work comes from HANDOFF.md. Keep milestone introductions for onboarding and planning. For everyday tasks, go straight to the request.</p>' +
        (chosen
          ? "<p>Included in your review. Check the full file changes before saving.</p>" +
            button("toggle", "Remove from selection", "minus")
          : button("toggle", "Include handoff fix", "plus", "primary")) +
        '<p class="hint">Review selected edits below to see the exact changes. Nothing is written until you save.</p></div>' +
        startupCard()
      );
    if (startupFinding(t))
      return (
        '<div class="auditNotice">Review the existing edit to HANDOFF.md first. Then run a new audit.' +
        btn("page:Changes", "Review file changes") +
        "</div>"
      );
    const thread = report.chats?.[report.current];
    const last = thread?.history.at(-1);
    return (
      '<div class="auditStep"><strong>' +
      (thread?.job
        ? "AI is working on your answer"
        : last?.review
          ? "Next step · Review the proposed fix"
          : last
            ? "Continue this discussion"
            : "Your input needed") +
      "</strong><p>" +
      esc(
        last?.review
          ? "Open the proposal to compare the wording, make an edit or keep the current text."
          : last?.followup ||
              (last
                ? "Open the discussion to read the reply and decide what to do next."
                : questionFor(t)),
      ) +
      "</p>" +
      button(
        "discuss",
        thread?.job
          ? "Check AI reply"
          : last
            ? last.review
              ? "Review AI proposal"
              : "Continue with AI"
            : "Answer in chat",
        "sparkles",
        "primary",
      ) +
      button(
        "later",
        report.deferred?.includes(report.current)
          ? "Reopen finding"
          : "Leave for later",
        "clock",
      ) +
      '<p class="hint">Your conversation stays with this finding. Saving other edits leaves it unchanged.</p></div>' +
      (t.unavailable
        ? "<details><summary>Why does this need follow-up?</summary><p>" +
          esc(t.unavailable) +
          "</p></details>"
        : "")
    );
  }
  const kept = (i) => report.kept?.[i];
  const resolved = (i) =>
    kept(i) ||
    report.applied?.includes(i) ||
    report.chats?.[i]?.history.at(-1)?.savedVersion;
  const count = items.filter((t, i) => !resolved(i) && editable(t)).length;
  const done = items.filter((t, i) => resolved(i)).length;
  const follow = items.length - count - done;
  function keepFinding() {
    const i = report.current;
    const old = {
      kept: report.kept,
      deferred: report.deferred,
      selected: report.selected,
    };
    report.kept = { ...report.kept, [i]: Date.now() };
    report.deferred = (report.deferred || []).filter((j) => j !== i);
    report.selected = selected.filter((j) => j !== i);
    if (!persist()) {
      Object.assign(report, old);
      return;
    }
    reopen();
  }
  function keptPanel(i) {
    const next = items.findIndex(
      (t, j) =>
        !resolved(j) && !selected.includes(j) && !report.deferred?.includes(j),
    );
    return (
      '<section class="auditNotice success" role="status"><strong>Resolved · Kept current wording</strong><p>Decision saved in this audit on ' +
      esc(new Date(kept(i)).toLocaleString()) +
      ". No file was changed for this finding.</p>" +
      (locked
        ? ""
        : next >= 0
          ? button(
              "go-" + next,
              "Next open finding · " + (next + 1),
              "arrow-right",
              "primary",
            )
          : selected.length
            ? button(
                "review",
                "Review " +
                  selected.length +
                  " selected " +
                  (selected.length === 1 ? "edit" : "edits"),
                "check",
                "primary",
              )
            : button(
                "overview",
                "View audit summary",
                "list-checks",
                "primary",
              )) +
      button("reopen", "Reopen finding", "rotate-ccw") +
      "</section>"
    );
  }
  const sources = result.reviewed || [...managedFiles, ...report.include];
  const omitted = refs.filter((f) => !sources.includes(f));
  const title = (t) => t.title || t.problem;
  const stamp = (r) =>
    new Date(r.time).toLocaleString() +
    " · " +
    (r.focus || "General audit").slice(0, 58);
  const status = (t, i) =>
    kept(i)
      ? "Resolved · Kept"
      : report.chats?.[i]?.history.at(-1)?.savedVersion
        ? "Saved from chat"
        : report.applied?.includes(i)
          ? "Applied to file"
          : !editable(t)
            ? report.deferred?.includes(i)
              ? "Left for later"
              : "Needs follow-up"
            : report.applied
              ? "Left unchanged"
              : selected.includes(i)
                ? "Selected for review"
                : t.action === "remove"
                  ? "Removal proposed"
                  : handoff(t)
                    ? "Handoff option"
                    : "Edit proposed";
  const button = (id, label, ic = "", cls = "", disable = false) =>
    '<button type="button" data-audit="' +
    id +
    '" class="' +
    cls +
    '" ' +
    (disable ? "disabled" : "") +
    ">" +
    (ic ? icon(ic) : "") +
    esc(label) +
    "</button>";
  const row = (r, label, kind) =>
    '<section class="auditRule ' +
    kind +
    '"><small>' +
    label +
    "</small><h4>" +
    esc(r.scope) +
    "</h4><p>" +
    esc(r.text) +
    "</p><div>" +
    esc(r.why) +
    "</div></section>";
  function comparison(t) {
    return (
      '<div class="auditCompare">' +
      row(
        t.before,
        "Approved at revision " + result.rev + " · Rule " + t.rule,
        "old",
      ) +
      (t.action === "remove"
        ? '<section class="auditRule old"><small>Proposed removal</small><p>Remove this entire rule and its rationale.</p></section>'
        : row(
            t.replacement,
            report.applied?.includes(items.indexOf(t))
              ? "Applied wording"
              : "AI proposal",
            "new",
          )) +
      "</div>"
    );
  }
  const heading =
    '<div class="auditTools"><select aria-label="Saved audits">' +
    saved.reports
      .map(
        (r, i) =>
          '<option value="' +
          i +
          '" ' +
          (r === report ? "selected" : "") +
          ">" +
          esc(stamp(r)) +
          "</option>",
      )
      .join("") +
    "</select>" +
    button("setup", "New audit", "scan-search") +
    "</div>";
  modal(
    "Rule audit · " + s.p.name,
    '<div class="auditFrame"><div class="auditBanner">' +
      heading +
      '<span id="auditSaveStatus"></span></div><div class="auditColumns"><div class="auditIndex" role="region" aria-label="Findings"></div><section class="auditDetail" aria-label="Finding details" tabindex="-1"></section></div><div class="auditFoot"></div></div>',
  );
  const frame = $(".auditFrame"),
    list = frame.querySelector(".auditIndex"),
    detail = frame.querySelector(".auditDetail"),
    foot = frame.querySelector(".auditFoot");
  let reviewing = false,
    preview,
    project,
    filter = "all",
    busy = false;
  function saveProgress() {
    const ok = persist();
    $("#auditSaveStatus").textContent = ok
      ? "Report saved in this browser"
      : "Unsaved · storage full";
    return ok;
  }
  function index() {
    const y = list.scrollTop;
    list.innerHTML =
      '<div class="auditCounts"><strong>' +
      items.length +
      (items.length === 1 ? " finding" : " findings") +
      "</strong><p>" +
      count +
      (count === 1 ? " proposed edit" : " proposed edits") +
      " · " +
      follow +
      (follow === 1 ? " needs" : " need") +
      " follow-up" +
      (done ? " · " + done + " resolved" : "") +
      "</p></div>" +
      '<div class="auditFilters" role="group" aria-label="Filter findings">' +
      [
        ["all", "All"],
        ["edits", "Edits"],
        ["follow", "Follow-up"],
      ]
        .map(
          ([value, label]) =>
            '<button type="button" data-audit="filter-' +
            value +
            '" aria-pressed="' +
            (filter === value) +
            '">' +
            label +
            "</button>",
        )
        .join("") +
      "</div>" +
      button(
        "overview",
        "Summary · " +
          sources.length +
          " reviewed / " +
          omitted.length +
          " excluded",
        "files",
        report.current < 0 && !reviewing ? "active" : "",
      ) +
      items
        .map((t, i) =>
          filter !== "all" &&
          (resolved(i) || (filter === "edits") !== editable(t))
            ? ""
            : '<button type="button" aria-current="' +
              (report.current === i && !reviewing) +
              '" class="auditEntry ' +
              (report.current === i && !reviewing ? "active" : "") +
              '" data-audit="' +
              i +
              '"><small class="' +
              (resolved(i)
                ? "mint"
                : !editable(t)
                  ? "amber"
                  : selected.includes(i)
                    ? "mint"
                    : "") +
              '">' +
              String(i + 1).padStart(2, "0") +
              " · " +
              status(t, i) +
              (ruleEdit(t) ? " · Rule " + t.rule : "") +
              "</small><strong>" +
              esc(title(t)) +
              "</strong></button>",
        )
        .join("");
    if (!list.querySelector(".auditEntry"))
      list.insertAdjacentHTML(
        "beforeend",
        '<p class="auditEmpty">No findings in this view.</p>',
      );
    list.scrollTop = y;
  }
  function coverage() {
    return (
      '<details class="auditCoverage"><summary>' +
      sources.length +
      " files reviewed · " +
      omitted.length +
      " references excluded</summary><p>Only reviewed files and their pending differences were supplied to AI.</p>" +
      sources.map((f) => "<div>" + esc(f) + "</div>").join("") +
      (omitted.length
        ? "<h4>Excluded from this audit</h4>" +
          omitted.map((f) => "<div>" + esc(f) + "</div>").join("") +
          button("setup", "Choose references for a new audit", "plus")
        : "") +
      "</details>"
    );
  }
  function notice() {
    if (report.applied)
      return (
        '<div class="auditNotice success">Saved ' +
        report.applied.length +
        (report.applied.length === 1 ? " change" : " changes") +
        " in " +
        esc(report.files?.join(" and ") || "docs/RULES.md") +
        " · Revision " +
        report.version +
        ". " +
        (items.length - report.applied.length) +
        (items.length - report.applied.length === 1
          ? " other finding was"
          : " other findings were") +
        " left unchanged. Run a new audit to check the latest rules." +
        btn("page:Activity", "Open History", "history") +
        "</div>"
      );
    if (stale)
      return (
        '<div class="auditNotice">Read-only report from version ' +
        result.rev +
        ". The project has changed. Run a new audit before applying edits.</div>"
      );
    if (pending)
      return (
        '<div class="auditNotice">Pending changes to docs/RULES.md block saving. Review those changes and run a fresh audit. ' +
        btn("page:Changes", "Open Review") +
        "</div>"
      );
    return "";
  }
  function draw(reset = true) {
    index();
    const i = report.current,
      t = items[i],
      chosen = selected.includes(i);
    let html = notice();
    if (!t) {
      html +=
        "<small>Audit overview · Version " +
        result.rev +
        "</small><h2>" +
        esc(report.focus || "General rule audit") +
        "</h2>" +
        markdown(result.summary) +
        coverage() +
        "<p>Each finding is independent. Only selected edits can be saved. Follow-up items have no automatic change.</p>" +
        button("setup", "Change focus & run a new audit", "scan-search") +
        button("forget", "Delete saved report", "trash-2", "flat");
    } else {
      html +=
        '<div class="auditMeta"><small>Finding ' +
        (i + 1) +
        " of " +
        items.length +
        " · " +
        esc(t.kind) +
        '</small><span class="' +
        (resolved(i) ? "mint" : editable(t) ? "" : "amber") +
        '">' +
        status(t, i) +
        "</span></div><h2>" +
        esc(title(t)) +
        "</h2>" +
        (kept(i) ? keptPanel(i) : "") +
        (t.title ? "<p>" + esc(t.problem) + "</p>" : "") +
        '<div class="auditEvidence"><strong>Evidence</strong><p class="evidence">' +
        esc(t.source) +
        "</p></div>" +
        (kept(i)
          ? "<h3>Original recommendation</h3><p>"
          : "<h3>Recommendation</h3><p>") +
        esc(recommendation(t)) +
        "</p>" +
        (kept(i)
          ? ""
          : ruleEdit(t)
            ? "<h3>" +
              (t.action === "edit" ? "Replace" : "Remove") +
              " rule " +
              t.rule +
              " · docs/RULES.md</h3>" +
              comparison(t) +
              (!locked
                ? button(
                    "toggle",
                    chosen
                      ? "Remove from selection"
                      : "Select this " +
                          (t.action === "edit" ? "edit" : "removal"),
                    chosen ? "check-check" : "plus",
                    chosen ? "selectedEdit" : "ask",
                  )
                : "")
            : guide(t, chosen)) +
        '<div class="choices">' +
        (!kept(i) && (editable(t) || (locked && report.applied?.includes(i)))
          ? button("discuss", "Ask AI about this finding", "sparkles")
          : "") +
        (!locked && !resolved(i)
          ? button("keep", "Keep current wording", "check")
          : "") +
        (!editable(t) && !locked && !kept(i)
          ? button(
              "focus",
              "Run another audit on this issue",
              "scan-search",
              "flat",
            )
          : "") +
        "</div>";
    }
    detail.innerHTML =
      '<div class="auditContent"><div class="auditState">' +
      (report.applied
        ? "Saved decision"
        : "AI audit · Revision " + result.rev + " · No files changed") +
      "</div>" +
      html +
      "</div>";
    if (reset) detail.scrollTop = 0;
    foot.innerHTML =
      button("prev", "Previous", "arrow-left", "flat", i < 0) +
      button("next", "Next", "arrow-right", "flat", i >= items.length - 1) +
      '<div class="spacer"></div><span aria-live="polite">' +
      (locked
        ? "Read only"
        : selected.length
          ? "Selected · " + selected.length + " of " + count + " proposed edits"
          : count
            ? "No edits selected"
            : "No edits to approve") +
      "</span>" +
      button("close", "Close report", "", "flat") +
      (locked || !count
        ? ""
        : button(
            "review",
            selected.length
              ? "Review " +
                  selected.length +
                  " selected " +
                  (selected.length === 1 ? "edit" : "edits")
              : "Review selected edits",
            "check",
            "primary",
            !selected.length,
          ));
    paint();
    saveProgress();
  }
  async function reviewSelected() {
    if (locked || !selected.length) return;
    if (selected.some((j) => !items[j] || !editable(items[j]))) {
      $("#error").textContent =
        "An edit is no longer available. Start a new audit.";
      return;
    }
    project = structuredClone(s.p);
    const includeHandoff = selected.some((j) => handoff(items[j]));
    if (includeHandoff) project.focusedHandoff = true;
    const rules = selected.map((j) => items[j]).filter(ruleEdit);
    for (const edit of rules.sort((a, b) => b.rule - a.rule)) {
      if (edit.action === "edit")
        project.rules[edit.rule - 1] = edit.replacement;
      else project.rules.splice(edit.rule - 1, 1);
    }
    frame.inert = busy = true;
    try {
      const response = await api("savePreview", {
        p: project,
        rev: result.rev,
      });
      if (!frame.isConnected || !dialog.open) return;
      preview = response.changes;
      if (
        Object.keys(preview).length !==
          Number(includeHandoff) + Number(!!rules.length) ||
        (rules.length && !("docs/RULES.md" in preview)) ||
        (includeHandoff && !("HANDOFF.md" in preview))
      )
        throw Error(
          "The file changes no longer match your selection. Run a new audit.",
        );
    } catch (error) {
      frame
        .closest("form")
        ?.querySelector("#error")
        ?.replaceChildren(error.message);
      return;
    } finally {
      frame.inert = busy = false;
    }
    reviewing = true;
    index();
    detail.innerHTML =
      '<div class="auditContent"><small>Final review · ' +
      esc(Object.keys(preview).join(" and ")) +
      "</small><h2>Confirm " +
      selected.length +
      " " +
      (selected.length === 1 ? "change" : "changes") +
      "</h2><p>Only the edits below will be saved. All other documents stay unchanged.</p>" +
      items
        .map((t, i) =>
          selected.includes(i)
            ? "<h3>Finding " +
              (i + 1) +
              " · " +
              esc(title(t)) +
              "</h3>" +
              (ruleEdit(t) ? comparison(t) : startupCard())
            : "",
        )
        .join("") +
      Object.entries(preview)
        .map(
          ([path, text]) =>
            '<details class="auditDiff" open><summary>Exact file changes · ' +
            esc(path) +
            "</summary>" +
            diff(text) +
            "</details>",
        )
        .join("") +
      "<h3>Left unchanged · " +
      (items.length - selected.length) +
      "</h3>" +
      items
        .map((t, i) =>
          !selected.includes(i)
            ? "<p>Finding " +
              (i + 1) +
              " · " +
              esc(title(t)) +
              " <small>(" +
              (kept(i)
                ? "Resolved · Kept current wording"
                : editable(t)
                  ? "Not selected"
                  : status(t, i)) +
              ")</small></p>"
            : "",
        )
        .join("") +
      "</div>";
    detail.scrollTop = 0;
    foot.innerHTML =
      button("back", "Back to findings", "arrow-left") +
      '<div class="spacer"></div>' +
      button(
        "save",
        Object.keys(preview).length > 1
          ? "Save both files"
          : "Save " + Object.keys(preview)[0].split("/").pop(),
        "check",
        "primary",
      );
    detail.focus();
    paint();
  }
  frame.querySelector("select").onchange = (e) => {
    saved.active = +e.target.value;
    reopen();
  };
  frame.onclick = async (e) => {
    const action = e.target.closest("[data-audit]")?.dataset.audit;
    if (!action || busy) return;
    const t = items[report.current];
    if (action.startsWith("filter-")) {
      filter = action.slice(7);
      index();
      list.querySelector('[data-audit="' + action + '"]').focus();
      paint();
      return;
    }
    if (action === "setup") return setup();
    if (action === "forget") {
      if (
        !confirm(
          "Delete this saved audit from this browser? Project files stay unchanged.",
        )
      )
        return;
      saved.reports.splice(saved.active, 1);
      saved.active = 0;
      persist();
      return saved.reports.length ? reopen() : setup();
    }
    if (action === "close") {
      if (saveProgress()) dialog.close();
      return;
    }
    if (action === "review") return reviewSelected();
    if (action === "keep" && !locked) return keepFinding();
    if (action === "reopen") {
      delete report.kept[report.current];
      if (persist()) reopen();
      return;
    }
    if (action.startsWith("go-")) {
      report.current = Number(action.slice(3));
      filter = "all";
      reviewing = false;
      draw();
      list.querySelector(".active")?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (action === "later") {
      report.deferred ??= [];
      if (report.deferred.includes(report.current))
        report.deferred = report.deferred.filter((j) => j !== report.current);
      else {
        report.deferred.push(report.current);
        report.current =
          report.current + 1 < items.length ? report.current + 1 : -1;
        filter = "all";
      }
      draw();
      return;
    }
    if (action === "discuss") {
      report.chats ??= {};
      const chat = (report.chats[report.current] ??= { history: [] });
      if (!saveProgress()) return;
      const finding = {
        title: title(t),
        problem: t.problem,
        source: t.source,
        fix: recommendation(t),
        question: questionFor(t),
        constraint: t.unavailable,
        revision: result.rev,
      };
      const audit = {
        chat,
        finding,
        persist,
        keep: keepFinding,
        back: () => act("audit"),
      };
      const turn = chat.history.at(-1);
      if (
        !editable(t) &&
        !chat.job &&
        !turn?.savedVersion &&
        turn?.review?.rev === s.rev
      )
        return showReview(
          turn.review,
          turn.reviewRequest || JSON.stringify(finding) + "\n" + turn.question,
          turn,
          persist,
          audit,
        );
      return ask("", audit);
    }
    if (action === "focus") {
      setup();
      dialog.querySelector("textarea").value = (
        "Revisit this finding and suggest a specific fix if supported. " +
        t.problem +
        " Sources: " +
        t.source
      ).slice(0, 1400);
      return;
    }
    if (action === "save" && reviewing && !locked && selected.length) {
      if (
        selected.some(
          (j) =>
            !editable(items[j]) ||
            (ruleEdit(items[j]) &&
              JSON.stringify(items[j].before) !==
                JSON.stringify(s.p.rules[items[j].rule - 1])),
        )
      ) {
        $("#error").textContent = "Rule wording changed. Start a new audit.";
        return;
      }
      busy = true;
      frame.inert = true;
      try {
        const next = await api("save", {
          source: "audit",
          p: project,
          rev: result.rev,
          preview,
        });
        report.files = Object.keys(preview);
        report.applied = [...selected];
        report.version = next.rev;
        report.current = -1;
        persist();
        apply(next);
        act("audit");
      } catch (err) {
        frame.inert = false;
        busy = false;
        $("#error").textContent = err.message;
      }
      return;
    }
    reviewing = false;
    if (action === "toggle" && !locked) {
      $("#error").textContent = "";
      if (selected.includes(report.current))
        selected.splice(selected.indexOf(report.current), 1);
      else {
        if (handoff(t)) {
          const prior = selected.findIndex((j) => handoff(items[j]));
          if (prior >= 0) {
            $("#error").textContent =
              "The same startup change is already selected under finding " +
              (selected[prior] + 1) +
              ". Review it there.";
            return;
          }
        }
        selected.push(report.current);
      }
      draw(false);
      frame
        .querySelector('[data-audit="toggle"]')
        ?.focus({ preventScroll: true });
      return;
    }
    if (action === "overview") report.current = -1;
    if (action === "next" || action === "prev") {
      filter = "all";
      report.current += action === "next" ? 1 : -1;
    }
    if (/^\d+$/.test(action)) report.current = +action;
    draw();
    detail.focus({ preventScroll: true });
    list.querySelector(".active")?.scrollIntoView({ block: "nearest" });
  };
  if (!items.length) report.current = -1;
  draw();
  list.querySelector(".active")?.scrollIntoView({ block: "nearest" });
}
