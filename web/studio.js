let processIndex = 0,
  draftSpec = null,
  studio = null;
const creatorKey = () => "tenet-creator-" + s.id;
function rememberCreator() {
  if (studio)
    localStorage.setItem(
      creatorKey(),
      JSON.stringify({ studio, flowDraft, draftSpec }),
    );
}
function resumeCreator() {
  const saved = JSON.parse(localStorage.getItem(creatorKey()));
  if (!saved) return;
  if (saved.studio.rev !== s.rev) {
    return modal(
      "Project changed",
      "<p>This interview started before the latest project update. Its draft cannot replace the current process. Copy any answers you want to reuse.</p>" +
        dialogue(saved.studio.history) +
        "<p>" +
        esc(saved.studio.question) +
        "</p>",
      "Discard old interview",
      () => {
        localStorage.removeItem(creatorKey());
        dialog.close();
        renderProcess();
      },
    );
  }
  studio = saved.studio;
  if (saved.flowDraft)
    openDraft(studio.index, saved.draftSpec, saved.flowDraft);
  if (!saved.flowDraft || studio.job) {
    $(".flowTop").outerHTML = processBar();
    paint();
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
  const dirty = !!flowDraft,
    spec = processSettings(),
    saved = !!localStorage.getItem(creatorKey());
  return (
    '<div class="flowTop">' +
    (dirty
      ? "<strong>" + esc(spec.name) + " · Draft</strong>"
      : btn("flowList", spec.name, "chevron-down")) +
    btn(
      "flowSettings",
      spec.intent,
      "sliders-horizontal",
      "intent",
      "Edit intent and scope",
    ) +
    "<small>" +
    steps().length +
    ' steps</small><div class="spacer"></div>' +
    (dirty
      ? btn("flowDiscard", "Discard")
      : btn("flowText", "Document", "file-text")) +
    ((flowDraft && studio) || (!dirty && !studio)
      ? btn(
          "flowBuild",
          studio ? "Continue interview" : "Rebuild with AI",
          "sparkles",
          "ask",
        )
      : "") +
    btn("flowAudit", "Audit process", "scan-search") +
    (!dirty && saved && !studio
      ? btn("flowResume", "Resume interview", "history", "ask")
      : "") +
    (dirty
      ? btn("flowSave", "Review changes", "check", "primary")
      : btn(
          "flowNew",
          studio ? "Resume creator" : "New process",
          "plus",
          "primary",
        )) +
    "</div>"
  );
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
        $(".flowTop").outerHTML = processBar();
        paint();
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
      text.textContent = original;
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
      '</p><textarea placeholder="Describe your goals, constraints or feedback…" ' +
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
    (key === "flowNew" || key === "flowBuild") &&
    !studio &&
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
    localStorage.removeItem(creatorKey());
    studio = null;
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
  function start(message = "") {
    modal(
      "Audit rules",
      "<p>Compare " +
        s.p.rules.length +
        " approved rules with the team, processes, brief and handoff. Look for conflicts, duplicated effort, scope creep and ways to save time or tokens.</p>" +
        '<label>Optional focus<textarea name="focus" maxlength="1400" placeholder="Are routine fixes triggering a full build or an unnecessary review?">' +
        esc(saved.focus) +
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
                  (saved.include?.includes(f) ? "checked" : "") +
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
      "Run AI audit",
      (data) => {
        saved.job = crypto.randomUUID();
        saved.focus = data.focus;
        saved.include = refs.filter((f, j) => data["ref" + j]);
        localStorage.setItem(key, JSON.stringify(saved));
        run(true);
      },
    );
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
    trackJob($("#ruleProgress"), saved, launch ? "auditRules" : "", (state) => {
      delete saved.job;
      localStorage.removeItem(key);
      if (state.state === "failed") return start(state.message);
      report(state.result);
    });
  }
  function report(result) {
    const locked = result.rev !== s.rev || "docs/RULES.md" in s.pending;
    const row = (r) =>
      "<p><b>" +
      esc(r.scope) +
      "</b> · " +
      esc(r.text) +
      "</p><small>" +
      esc(r.why) +
      "</small>";
    const edits = result.findings.filter((t) => t.action !== "discuss");
    modal(
      "Rule audit · " +
        result.findings.length +
        (result.findings.length === 1 ? " finding" : " findings"),
      markdown(result.summary) +
        (locked
          ? '<p class="warn">Resolve pending rules or refresh the project, then run a fresh audit before applying changes.</p>' +
            btn("page:Changes", "Open changes")
          : "") +
        result.findings
          .map(
            (t) =>
              findings([t]) +
              (t.action === "discuss"
                ? ""
                : '<div class="ruleFix"><div class="red">' +
                  row(t.before) +
                  "</div>" +
                  (t.action === "edit"
                    ? '<div class="green">' + row(t.replacement) + "</div>"
                    : "<p>Remove this duplicate rule.</p>") +
                  (locked
                    ? ""
                    : '<label class="refChoice"><input type="checkbox" name="edit' +
                      t.rule +
                      '"> ' +
                      (t.action === "edit" ? "Replace" : "Remove") +
                      " rule " +
                      t.rule +
                      "</label>") +
                  "</div>"),
          )
          .join("") +
        (!result.findings.length
          ? "<p>No actionable issues found in the supplied documents.</p>"
          : "") +
        btn("repeatAudit", "Change focus", "scan-search"),
      edits.length && !locked ? "Review selected edits" : "",
      (data) => {
        const chosen = edits.filter((t) => data["edit" + t.rule]);
        if (!chosen.length)
          throw Error("Select one or more suggested edits first.");
        const project = structuredClone(s.p);
        for (const t of chosen.sort((a, b) => b.rule - a.rule)) {
          if (t.action === "edit") project.rules[t.rule - 1] = t.replacement;
          else project.rules.splice(t.rule - 1, 1);
        }
        modal(
          "Review " + chosen.length + " rule changes",
          "<p>Only docs/RULES.md will change. The new version will appear in Activity.</p>" +
            chosen
              .map(
                (t) =>
                  '<article><div class="red">' +
                  row(t.before) +
                  "</div>" +
                  (t.action === "edit"
                    ? '<div class="green">' + row(t.replacement) + "</div>"
                    : "<p>Remove rule</p>") +
                  "</article>",
              )
              .join(""),
          "Approve and save",
          async () => {
            const state = await api("save", { p: project, rev: result.rev });
            apply(state);
            toast("Approved rules updated");
          },
          btn("returnAudit", "Back"),
        );
        dialog.querySelector("[data-act=returnAudit]").onclick = () =>
          report(result);
      },
    );
    dialog.querySelector("[data-act=repeatAudit]").onclick = () => start();
  }
  if (saved.job) return run(false);
  start();
}
