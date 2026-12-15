let flowEditorOpen = false,
  flowPan = false,
  flowDraft = null,
  flowReview = null,
  priorChart = null,
  activeStep = 0,
  flowZoom = 1,
  flowPositions = [],
  flowDrag = null;
const steps = () => flowDraft || selectedProcess().flow;
function checkPaths(nodes) {
  const issues = [];
  const reached = new Set([1]),
    done = new Set();
  for (let k = 0; k < nodes.length; k++)
    nodes.forEach((n, i) => {
      if (reached.has(i + 1)) n.routes.forEach((r) => reached.add(r.to));
      if (!n.routes.length || n.routes.some((r) => done.has(r.to)))
        done.add(i + 1);
    });
  nodes.forEach((n, i) => {
    const add = (problem) =>
      issues.push({
        kind: "Path check",
        source: "Step " + (i + 1),
        problem,
        fix: "Review the outgoing connections and conditions.",
      });
    if (!reached.has(i + 1)) add("No path from the start.");
    if (!done.has(i + 1)) add("This step has no path to a finish.");
    if (
      n.routes.length > 1 &&
      n.routes.some((r) => !r.when.trim() || r.when === "Next")
    )
      add("A branch has no specific condition.");
    if (!n.owner.trim() || !n.title.trim() || !n.detail.trim())
      add("Missing owner, title or instructions.");
  });
  return issues;
}
function findings(items) {
  return items
    .map(
      (t) =>
        `<div class="finding"><small>${esc(t.kind)} · ${esc(t.source)}</small><h3>${esc(t.problem)}</h3><p>${esc(t.fix)}</p></div>`,
    )
    .join("");
}
function processView() {
  if (activeStep >= steps().length) activeStep = 0;
  return `<div class="flowBody">
    <div class="flowStage" tabindex="0" aria-label="Process map. Select a step to edit. Use arrow keys on a focused step to move it."><div class="flowPaper"><div class="flowWorld"></div></div></div>
    <div class="flowTools" role="group" aria-label="Map tools">
      ${btn("flowPointer", "", "mouse-pointer-2", "", "Select and edit steps")}
      ${btn("flowPan", "", "hand", "", "Pan map")}
      ${btn("flowOutline", "", "list-tree", "", "Browse steps and path checks")}
      ${btn("flowArrange", "", "network", "", "Auto-arrange steps")}
      ${historyButtons()}
    </div>
    <div class="flowCommands">
    ${btn("flowSettings", "", "sliders-horizontal", "", "Intent and routing")}
    ${flowDraft ? "" : btn("flowText", "", "file-text", "", "Open approved process file")}
    ${!flowDraft || studio ? btn("flowBuild", studio ? "Interview" : "Rebuild", "sparkles", "", "Continue or start an AI interview") : ""}
    ${btn("flowAudit", "Audit", "scan-search", "", "Audit process")}
    ${flowDraft ? "" : btn("flowNew", "New process", "plus")}
    </div>
    <div class="flowControls">${btn("flowFit", "", "maximize", "", "Fit process")}${btn("flowMinus", "", "zoom-out", "", "Zoom out")}<button title="Reset zoom" data-act="flowReset">${Math.round(flowZoom * 100)}%</button>${btn("flowPlus", "", "zoom-in", "", "Zoom in")}</div>
    <aside class="flowSide" aria-label="Edit step" hidden></aside>
    <div class="flowReviewBar"></div></div>`;
}
function reviewFlowBar() {
  const bar = $(".flowReviewBar");
  if (!bar) return;
  const pending = "docs/PROCESS.md" in s.pending;
  bar.innerHTML =
    (pending ? btn("page:Changes", "Review external edit", "file-diff") : "") +
    (flowDraft
      ? btn("flowDiscard", "", "trash-2", "flat", "Discard process draft") +
        '<span class="flowDraftStatus" role="status">' +
        (flowSaved ? "Draft saved in browser" : "Unsaved · storage full") +
        "</span>" +
        (priorChart
          ? btn(
              "flowUndoChart",
              "",
              "undo-2",
              "flat",
              "Restore draft before AI changes",
            )
          : "") +
        (flowReview || studio?.history.length
          ? btn("flowNotes", "", "notebook-text", "", "Proposal notes")
          : "") +
        btn("flowSave", "Review changes", "", "primary")
      : "");
  bar.hidden = !bar.innerHTML;
}
function positionStepEditor() {
  const side = $(".flowSide"),
    card = $(".stepCard.current"),
    body = $(".flowBody");
  if (!side || side.hidden || !card || !body) return;
  const area = body.getBoundingClientRect(),
    anchor = card.getBoundingClientRect();
  if (area.width < 790) {
    side.style.cssText = "";
    return;
  }
  const right = anchor.right - area.left + 21,
    left = anchor.left - area.left - side.offsetWidth - 21;
  const fitsRight = right + side.offsetWidth < area.width - 12;
  const x = fitsRight
    ? right
    : Math.max(12, Math.min(left, area.width - side.offsetWidth - 12));
  const center = anchor.top + anchor.height / 2 - area.top;
  const top = Math.max(
    68,
    Math.min(
      center - side.offsetHeight / 2,
      area.height - side.offsetHeight - 83,
    ),
  );
  side.style.cssText = `left:${x}px;top:${top}px;--tip:${Math.max(24, Math.min(side.offsetHeight - 24, center - top))}px`;
  side.dataset.side = fitsRight ? "right" : "left";
}
const flowResize = new ResizeObserver(positionStepEditor);
function storeProcessLayout() {
  recordEdit();
  if (flowDraft) return rememberCreator();
  try {
    localStorage.setItem(processLayoutKey(), JSON.stringify(flowPositions));
  } catch {
    toast("This layout could not be saved in this browser.");
  }
}
function flowLayout() {
  const nodes = steps(),
    depth = nodes.map(() => 0);
  nodes.forEach((n, i) =>
    n.routes.forEach((r) => {
      if (r.to > i + 1)
        depth[r.to - 1] = Math.max(depth[r.to - 1], depth[i] + 1);
    }),
  );
  const rows = depth.map((d) => depth.filter((k) => k == d).length);
  const cols = Math.max(...rows);
  flowPositions = depth.map((d, i) => [
    40 +
      ((cols - rows[i]) / 2 + depth.slice(0, i).filter((k) => k === d).length) *
        328,
    82 + d * 175,
  ]);
}
function drawFlow(center = false) {
  const world = $(".flowWorld");
  if (!world) return;
  const nodes = steps();
  if (!flowDraft && !flowPositions.length)
    flowPositions = JSON.parse(
      localStorage.getItem(processLayoutKey()) || "[]",
    );
  if (flowPositions.length !== nodes.length) flowLayout();
  const width =
      Math.max(...flowPositions.map(([x]) => x)) +
      328 +
      (nodes.some((n, i) => n.routes.some((r) => r.to !== i + 2)) ? 100 : 0),
    height = Math.max(...flowPositions.map(([, y]) => y)) + 204;
  const stage = $(".flowStage");
  if (
    !stage.dataset.initialized &&
    center &&
    flowZoom === 1 &&
    stage.clientWidth >= 790
  ) {
    flowZoom = Math.max(
      0.78,
      Math.min(
        1,
        stage.clientHeight / (height + 12),
        stage.clientWidth / width,
      ),
    );
    $("[data-act=flowReset]").textContent = Math.round(flowZoom * 100) + "%";
  }
  stage.dataset.initialized = "true";
  $(".flowPaper").style.cssText =
    "width:" + width * flowZoom + "px;height:" + height * flowZoom + "px";
  world.style.cssText =
    "width:" +
    width +
    "px;height:" +
    height +
    "px;transform:scale(" +
    flowZoom +
    ")";
  const arrows = [];
  for (const [i, n] of nodes.entries()) {
    const [x, y] = flowPositions[i];
    n.routes.forEach((r, k) => {
      const [u, v] = flowPositions[r.to - 1],
        a = x + 140,
        b = u + 140,
        mid = (y + 112 + v) / 2,
        reverse = v <= y + 112;
      const lane = width - 20 - ((i * 3 + k) % 9) * 10;
      const viaSide = reverse || v - y > 230;
      const left = x + 140 < width / 2 - 55 && u + 140 < width / 2 - 55;
      const port = left ? x - 10 : x + 290;
      const input = left ? u - 10 : u + 290;
      const path = viaSide
        ? `M${port + (left ? 10 : -10)} ${y + 32 + (k % 5) * 10} H${port} V${y + 131 + (k % 4) * 5} H${lane} V${v - 15 - (k % 4) * 5} H${input} V${v + 72} H${input + (left ? 5 : -5)}`
        : `M${a} ${y + 112} V${mid} H${b} V${v - 6}`;
      arrows.push(
        `<path class="${flowEditorOpen && i === activeStep ? "focused" : "mutedPath"}" d="${path}" marker-end="url(#arrow)"><title>${esc(r.when)}</title></path>`,
      );
      if (!viaSide && r.when && r.when !== "Next")
        arrows.push(
          `<text x="${n.routes.length > 1 ? b : (a + b) / 2}" y="${mid - 5}" text-anchor="middle">${esc(r.when.slice(0, 32))}</text>`,
        );
    });
  }
  world.innerHTML =
    `<svg width="${width}" height="${height}"><defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><polygon points="0,0 6,3 0,6" fill="var(--text)"/></marker></defs>${arrows.join("")}</svg>` +
    nodes
      .map(
        (
          n,
          i,
        ) => `<button class="stepCard ${flowEditorOpen && i === activeStep ? "current" : ""}" data-act="flowSelect:${i}" data-step="${i}" style="left:${flowPositions[i][0]}px;top:${flowPositions[i][1]}px">
 <small>${icon(!i ? "play" : n.routes.length > 1 ? "git-branch" : n.routes.length ? "square-check" : "flag")} ${String(i + 1).padStart(2, "0")} · ${!i ? "Start" : n.routes.length > 1 ? "Decision" : n.routes.length ? "Action" : "Finish"}</small>
 <strong>${esc(n.title)}</strong><span>${esc(n.owner)}</span></button><button class="stepPlus" data-act="flowInsert:${i}" aria-label="Insert step after ${i + 1}" title="Click to insert a step or drag to connect another step" style="left:${flowPositions[i][0] + 126}px;top:${flowPositions[i][1] + 98}px">+</button>`,
      )
      .join("");
  paint();
  if (center) stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2;
  stage.classList.toggle("panning", flowPan);
  for (const mode of ["flowPointer", "flowPan"])
    $("[data-act=" + mode + "]").setAttribute(
      "aria-pressed",
      String(mode === "flowPan" ? flowPan : !flowPan),
    );
  stage.onscroll = positionStepEditor;
  positionStepEditor();
  stage.onkeydown = (e) => {
    const node = e.target.closest(".stepCard");
    if (e.key === "Escape") return processAction("flowClose");
    if (
      !node ||
      !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)
    )
      return;
    e.preventDefault();
    const i = +node.dataset.step,
      point = flowPositions[i],
      delta = e.shiftKey ? 40 : 10;
    const axis = ["ArrowLeft", "ArrowRight"].includes(e.key) ? 0 : 1;
    point[axis] = Math.max(
      14,
      point[axis] + (["ArrowLeft", "ArrowUp"].includes(e.key) ? -delta : delta),
    );
    drawFlow();
    storeProcessLayout();
    $('.stepCard[data-step="' + i + '"]').focus();
  };
  stage.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const plus = e.target.closest(".stepPlus");
    if (
      plus &&
      (studio?.job ||
        (studio && !flowDraft) ||
        (!flowDraft && hasProcessDraft()))
    )
      return;
    const node = !flowPan && e.target.closest(".stepCard");
    flowDrag = {
      i: node ? Number(node.dataset.step) : -1,
      from: plus ? Number(plus.dataset.act.split(":")[1]) : null,
      x: e.clientX,
      y: e.clientY,
      left: stage.scrollLeft,
      top: stage.scrollTop,
      origin: node && flowPositions[node.dataset.step],
    };
  };
  stage.onpointermove = (e) => {
    if (!flowDrag || !e.buttons) return;
    const d = flowDrag,
      dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    stage.setPointerCapture(e.pointerId);
    if (d.from !== null) {
      let path = $(".flowTrace");
      if (!path) {
        path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.classList.add("flowTrace");
        world.querySelector("svg").append(path);
      }
      const [x, y] = flowPositions[d.from];
      path.setAttribute(
        "d",
        `M${x + 140} ${y + 112} l${dx / flowZoom} ${dy / flowZoom}`,
      );
      return;
    }
    if (d.i < 0) {
      stage.scrollLeft = d.left - dx;
      stage.scrollTop = d.top - dy;
      return;
    }
    flowPositions[d.i] = [
      Math.max(12, d.origin[0] + dx / flowZoom),
      Math.max(12, d.origin[1] + dy / flowZoom),
    ];
    drawFlow();
  };
  stage.onpointerleave = () => {
    if (!flowDrag?.moved) flowDrag = null;
  };
  stage.onpointerup = stage.onpointercancel = (e) => {
    if (
      flowDrag &&
      !flowDrag.moved &&
      !e.target.closest("button") &&
      flowEditorOpen
    ) {
      flowEditorOpen = false;
      flowPanel();
      drawFlow();
    }
    if (flowDrag?.moved && flowDrag.from !== null) {
      $(".flowTrace")?.remove();
      const from = flowDrag.from;
      flowDrag = null;
      const target = document.elementFromPoint(e.clientX, e.clientY);
      if (e.type === "pointercancel" || !stage.contains(target)) return;
      const destination = target.closest(".stepCard");
      if (!destination) return processAction("flowInsert", from);
      const to = Number(destination.dataset.step) + 1;
      if (from + 1 === to || steps()[from].routes.some((r) => r.to === to))
        return toast("Choose a different step to connect.");
      activeStep = from;
      editFlow()[from].routes.push({ to, when: "" });
      flowEditorOpen = true;
      renderProcess();
      focusStep();
      Array.from(document.querySelectorAll(".flowSide .route input"))
        .at(-1)
        ?.focus();
      return;
    }
    if (flowDrag?.moved && flowDrag.i >= 0) storeProcessLayout();
    flowDrag = null;
  };
}
function flowPanel() {
  const side = $(".flowSide"),
    n = steps()[activeStep];
  if (!side) return;
  side.hidden = !flowEditorOpen;
  if (!flowEditorOpen) {
    side.innerHTML = "";
    return;
  }
  side.onkeydown = (e) => {
    if (e.key === "Escape") processAction("flowClose");
  };
  side.innerHTML =
    '<div class="flowEditorHeader">' +
    icon("workflow") +
    "<strong>Step " +
    (activeStep + 1) +
    '</strong><div class="spacer"></div>' +
    (steps().length > 1
      ? btn("flowRemove", "", "trash-2", "flat danger", "Remove step")
      : "") +
    btn("flowClose", "", "x", "flat", "Close step editor") +
    '</div><div class="flowFields">' +
    field("title", "Step name", n.title) +
    field("owner", "Owner", n.owner, "input", 'list="owners"') +
    '<datalist id="owners">' +
    s.p.team.map((a) => "<option>" + esc(a.name) + "</option>").join("") +
    "</datalist>" +
    '<div class="stepInstructions">' +
    field("detail", "Instructions", n.detail, "area", 'rows="2"') +
    btn("flowExpand", "", "expand", "flat", "Expand instructions") +
    "</div>" +
    "<h3>Paths from this step</h3>" +
    n.routes
      .map(
        (r, k) =>
          `<div class="route" data-edge="${k}">${field("when", "When", r.when)}${select(
            "to",
            "→ Step " + r.to,
            steps().flatMap((t, i) =>
              i === activeStep ? [] : [[i + 1, i + 1 + ". " + t.title]],
            ),
            r.to,
          )}${btn("flowCut:" + k, "", "x", "flat", "Disconnect path")}</div>`,
      )
      .join("") +
    (!n.routes.length ? "<p>This path ends here.</p>" : "") +
    '<div class="actions">' +
    btn("flowInsert:" + activeStep, "Insert step", "plus") +
    btn("flowBranch", "Add branch", "git-branch") +
    (steps().length > 1 ? btn("flowLink", "Connect existing", "link") : "") +
    "</div></div>";
  side.scrollTop = 0;
  side.oninput = (e) => {
    if (studio && (studio.job || !flowDraft)) {
      flowPanel();
      return interviewWindow();
    }
    const input = e.target,
      edge = input.closest(".route"),
      key = input.name;
    const node = editFlow()[activeStep];
    if (edge)
      node.routes[edge.dataset.edge][key] =
        key === "to" ? Number(input.value) : input.value;
    else node[key] = input.value;
    if (key === "to") flowPanel();
    recordEdit(input);
    rememberCreator();
    drawFlow();
  };
  paint();
  positionStepEditor();
}
function editFlow() {
  if (!flowDraft) {
    flowDraft = structuredClone(selectedProcess().flow);
    refreshProcessBar();
    reviewFlowBar();
    $(".flowCommands")
      .querySelectorAll(
        "[data-act=flowNew],[data-act=flowText],[data-act=flowBuild]",
      )
      .forEach((el) => el.remove());
    paint();
  }
  return flowDraft;
}
function renderProcess() {
  refreshProcessBar();
  flowResize.disconnect();
  main.className = "processPage";
  main.innerHTML = processView();
  reviewFlowBar();
  flowResize.observe($(".flowBody"));
  flowResize.observe($(".flowSide"));
  drawFlow(true);
  recordEdit();
  rememberCreator();
  flowPanel();
  paint();
}
function preserveChart() {
  priorChart = flowDraft
    ? structuredClone({
        flowDraft,
        draftSpec,
        flowPositions,
        activeStep,
        flowReview,
      })
    : null;
}
function resetFlow() {
  timeline = null;
  priorChart = null;
  flowResize.disconnect();
  flowEditorOpen = false;
  flowDrag = null;
  flowPan = false;
  processIndex = 0;
  studio = null;
  draftSpec = null;
  flowDraft = null;
  flowReview = null;
  activeStep = 0;
  flowPositions = [];
  flowZoom = 1;
}
function focusStep() {
  const stage = $(".flowStage"),
    card = $(".stepCard.current");
  if (!stage || !card) return;
  const bounds = stage.getBoundingClientRect(),
    rect = card.getBoundingClientRect();
  if (bounds.width < 790) stage.scrollTop += rect.top - bounds.top - 130;
  else if (rect.top < bounds.top + 63 || rect.bottom > bounds.bottom - 88)
    stage.scrollTop +=
      rect.top - bounds.top - (bounds.height - rect.height) / 2;
  if (rect.left < bounds.left + 72 || rect.right > bounds.right - 24)
    stage.scrollLeft +=
      rect.left - bounds.left - (bounds.width - rect.width) / 2;
  positionStepEditor();
  $(".flowSide input")?.focus({ preventScroll: true });
}
function processAction(key, id) {
  if (
    studio &&
    (studio.job || !flowDraft) &&
    ![
      "flowSend",
      "flowGenerate",
      "flowCancelStudio",
      "flowReset",
      "flowMinus",
      "flowPlus",
      "flowSelect",
    ].includes(key)
  )
    return interviewWindow();

  if (
    [
      "flowResume",
      "flowNew",
      "flowBuild",
      "flowSettings",
      "flowList",
      "flowOpen",
      "flowTemplate",
      "flowCancelStudio",
      "flowSend",
      "flowGenerate",
    ].includes(key)
  )
    return studioAction(key, id);
  if (key === "flowPointer" || key === "flowPan") {
    flowPan = key === "flowPan";
    if (flowPan) flowEditorOpen = false;
    drawFlow();
    flowPanel();
    return;
  }
  if (key === "flowOutline") {
    const issues = checkPaths(steps());
    return modal(
      "Steps and paths",
      steps()
        .map(
          (step, i) =>
            btn(
              "flowSelect:" + i,
              i + 1 + ". " + step.title + " · " + step.owner,
              "workflow",
              "project",
            ) +
            findings(
              issues.filter((issue) => issue.source === "Step " + (i + 1)),
            ),
        )
        .join("") +
        (issues.length
          ? ""
          : "<p>All steps have a path from start to finish.</p>"),
    );
  }
  if (key === "flowNotes")
    return modal(
      "Proposal notes",
      (studio?.history.length ? markdown(studio.history.at(-1).answer) : "") +
        (flowReview
          ? markdown(flowReview.summary) + findings(flowReview.findings)
          : ""),
    );
  if (key === "flowClose") {
    flowEditorOpen = false;
    flowPanel();
    drawFlow();
    $('.stepCard[data-step="' + activeStep + '"]')?.focus();
    return;
  }
  if (
    !studio &&
    !flowDraft &&
    hasProcessDraft() &&
    ["flowSelect", "flowInsert", "flowAudit", "flowDelete"].includes(key)
  )
    return resumeCreator();
  if (key === "flowSelect") {
    activeStep = +id;
    flowEditorOpen = true;
    flowPan = false;
    dialog.close();
    drawFlow();
    flowPanel();
    focusStep();
    return;
  }
  if (key === "flowExpand") {
    const field = $(".flowSide textarea");
    const expanded = field.classList.toggle("expanded");
    const button = $(".flowSide [data-act=flowExpand]");
    button.setAttribute("aria-expanded", String(expanded));
    button.title = expanded ? "Collapse instructions" : "Expand instructions";
    button.setAttribute("aria-label", button.title);
    button.innerHTML = icon(expanded ? "shrink" : "expand");
    paint();
    field.focus();
    return;
  }
  if (key === "flowUndoChart" && priorChart) {
    return modal(
      "Restore the earlier draft?",
      "This restores your steps and settings from before the last AI replacement. Later chart edits will be lost. Project files stay unchanged.",
      "Restore draft",
      () => {
        ({ flowDraft, draftSpec, flowPositions, activeStep, flowReview } =
          priorChart);
        if (studio && draftSpec) studio.spec = draftSpec;
        priorChart = null;
        dialog.close();
        renderProcess();
      },
    );
  }
  if (key === "flowDiscard") {
    return modal(
      "Discard process draft?",
      "This clears the draft and its interview in this browser. Approved files stay unchanged.",
      "Discard draft",
      () => {
        localStorage.removeItem(creatorKey());
        clearTimeline();
        renderRail();
        const prev = processIndex;
        resetFlow();
        processIndex = prev < specs().length ? prev : 0;
        dialog.close();
        renderProcess();
      },
    );
  }
  if (key === "flowText")
    return act("doc:" + Object.keys(s.docs).indexOf("docs/PROCESS.md"));
  if (key === "flowAudit") {
    const refs = Object.keys(s.docs).filter((f) => !managedFiles.includes(f));
    const extra = refs.length
      ? "<details><summary>Include reference documents (" +
        refs.length +
        ")</summary>" +
        refs
          .map(
            (f, i) =>
              '<label class="refChoice"><input type="checkbox" name="ref' +
              i +
              '">' +
              esc(f) +
              "</label>",
          )
          .join("") +
        "</details>"
      : "";
    return modal(
      "Audit process",
      extra +
        '<p>Codex will compare the current chart with the approved brief, rules, team and handoff. It checks conflicts, missing steps, scope and conditional paths. You can review its proposed chart before saving.</p><label>Optional context<textarea name="feedback" placeholder="Which steps are slowing you down?"></textarea></label><div id="auditStatus" role="status"></div>',
      "Run audit",
      async (data) => {
        const status = $("#auditStatus");
        status.textContent =
          "Reading the six managed documents and mapping the process…";
        const result = await api("auditFlow", {
          flow: steps(),
          spec: processSettings(),
          feedback: data.feedback,
          include: refs.filter((_, i) => data["ref" + i]),
        });
        if (!status.isConnected || !dialog.open) return;
        modal(
          "Process audit",
          markdown(result.summary) +
            findings([...result.findings, ...checkPaths(result.flow)]) +
            "<h3>Proposed process</h3><ol>" +
            result.flow.map((n) => "<li>" + esc(n.title) + "</li>").join("") +
            "</ol><p>Use this proposal to replace your current draft. Review the file changes before saving.</p>",
          "Use proposed chart",
          () => {
            preserveChart();
            flowDraft = result.flow;
            flowReview = result;
            activeStep = 0;
            flowPositions = [];
            dialog.close();
            renderProcess();
          },
        );
      },
    );
  }
  if (key === "flowSave" || key === "flowDelete") {
    const issues = key === "flowDelete" ? [] : checkPaths(steps());
    if (issues.length)
      return modal(
        "Resolve path issues",
        issues
          .map(
            (issue) =>
              findings([issue]) +
              btn(
                "flowSelect:" + (Number(issue.source.split(" ")[1]) - 1),
                "Edit " + issue.source.toLowerCase(),
                "pencil",
              ),
          )
          .join(""),
      );
    const proposal = structuredClone(steps()),
      rev = s.rev;
    const { flow, ...spec } = processSettings();
    const request = {
      flow: proposal,
      spec,
      index: processIndex,
      remove: key === "flowDelete",
    };
    return api("flowCheck", request).then((result) => {
      if (s.rev !== rev || JSON.stringify(proposal) !== JSON.stringify(steps()))
        return toast("The process changed. Review it again.");
      modal(
        "Review process changes",
        "<p>Only docs/PROCESS.md will change. You can restore this version from History.</p>" +
          (result.issues.length
            ? findings(result.issues)
            : "<p>No issues found by the local path, scope and owner checks.</p>") +
          diff(result.diff),
        request.remove ? "Delete process" : "Save process",
        async () => {
          const state = await api("flow", {
            ...request,
            preview: result.proposed,
            rev,
          });
          if (!request.remove) {
            try {
              localStorage.setItem(
                processLayoutKey(),
                JSON.stringify(flowPositions),
              );
            } catch {
              toast("File saved. The map layout could not be stored.");
            }
          } else
            for (let j = processIndex; j < specs().length; j++)
              localStorage.removeItem("flow-" + s.id + "-" + j);
          localStorage.removeItem(creatorKey());
          clearTimeline();
          resetFlow();
          apply(state);
          processIndex = request.remove ? 0 : request.index;
          flowPositions = [];
          renderProcess();
          toast("Saved docs/PROCESS.md · Version " + state.rev);
        },
        btn("flowAudit", "Audit with Codex", "sparkles"),
      );
    });
  }
  if (
    ["flowArrange", "flowFit", "flowPlus", "flowMinus", "flowReset"].includes(
      key,
    )
  ) {
    if (key === "flowArrange") {
      flowLayout();
      storeProcessLayout();
    } else if (key === "flowFit") {
      const stage = $(".flowStage"),
        world = $(".flowWorld");
      flowZoom = Math.max(
        0.25,
        Math.min(
          1,
          stage.clientWidth / world.offsetWidth,
          (stage.clientHeight - 76) / world.offsetHeight,
        ),
      );
      stage.scrollTop = 0;
    } else
      flowZoom =
        key === "flowReset"
          ? 1
          : Math.min(
              1.6,
              Math.max(0.35, flowZoom + (key === "flowPlus" ? 0.1 : -0.1)),
            );
    $("[data-act=flowReset]").textContent = Math.round(flowZoom * 100) + "%";
    drawFlow(true);
    return;
  }
  if (key === "flowRemove") {
    const index = activeStep;
    return modal(
      "Remove step?",
      "Incoming paths will follow this step’s outgoing paths. Check branch conditions before saving.",
      "Remove",
      () => {
        const list = editFlow(),
          routes = list[index].routes;
        list.splice(index, 1);
        list.forEach(
          (n, i) =>
            (n.routes = n.routes
              .flatMap((r) =>
                r.to === index + 1
                  ? routes.map((t) => ({
                      ...t,
                      when: r.when === "Next" ? t.when : r.when,
                    }))
                  : [r],
              )
              .map((r) => ({ ...r, to: r.to > index + 1 ? r.to - 1 : r.to }))
              .filter((r) => r.to !== i + 1)),
        );
        activeStep = 0;
        dialog.close();
        renderProcess();
      },
    );
  }
  const list = editFlow();
  flowEditorOpen = true;
  if (key === "flowCut") list[activeStep].routes.splice(+id, 1);
  if (key === "flowLink")
    list[activeStep].routes.push({ to: activeStep ? 1 : 2, when: "" });
  if (["flowInsert", "flowBranch", "flowAdd"].includes(key)) {
    const branch = key === "flowBranch",
      i = branch ? activeStep : key === "flowAdd" ? list.length - 1 : +id;
    const at = branch ? list.length : i + 1;
    for (const n of list) for (const r of n.routes) if (r.to > at) r.to++;
    const parent = list[i];
    list.splice(at, 0, {
      title: "New step",
      owner: parent.owner,
      detail: "",
      routes: branch ? [] : parent.routes,
    });
    if (branch) parent.routes.push({ to: at + 1, when: "" });
    else parent.routes = [{ to: at + 1, when: "Next" }];
    activeStep = at;
  }
  if (list.length !== flowPositions.length) flowPositions = [];
  renderProcess();
  focusStep();
}
