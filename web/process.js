let flowDraft = null,
  flowReview = null,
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
  const dirty = !!flowDraft;
  const nodes = steps();
  if (activeStep >= nodes.length) activeStep = 0;
  return (
    processBar() +
    ` <div class="flowBody"><div class="flowStage"><div class="flowPaper"><div class="flowWorld"></div></div></div>
 <div class="seg flowControls">${btn("flowMinus", "", "minus", "", "Zoom out")}<button data-act="flowReset">${Math.round(flowZoom * 100)}%</button>${btn("flowPlus", "", "plus", "", "Zoom in")}${btn("flowArrange", "", "network", "", "Auto-arrange")}</div>
 <aside class="flowSide"></aside></div>`
  );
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
    32 + d * 175,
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
    height = Math.max(...flowPositions.map(([, y]) => y)) + 166;
  const stage = $(".flowStage");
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
        : `M${a} ${y + 112} C${a} ${mid} ${b} ${mid} ${b} ${v - 5}`;
      arrows.push(
        `<path class="${i === activeStep ? "focused" : "mutedPath"}" d="${path}" marker-end="url(#arrow)"><title>${esc(r.when)}</title></path>`,
      );
      if (n.routes.length === 1 && !viaSide && r.when && r.when !== "Next")
        arrows.push(
          `<text x="${(a + b) / 2}" y="${mid - 5}" text-anchor="middle">${esc(r.when.slice(0, 32))}</text>`,
        );
    });
  }
  world.innerHTML =
    `<svg width="${width}" height="${height}"><defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><polygon points="0,0 6,3 0,6" fill="#b99dfa"/></marker></defs>${arrows.join("")}</svg>` +
    nodes
      .map(
        (
          n,
          i,
        ) => `<button class="stepCard ${i === activeStep ? "current" : ""}" data-act="flowSelect:${i}" data-step="${i}" style="left:${flowPositions[i][0]}px;top:${flowPositions[i][1]}px">
 <small>${icon(!i ? "play" : n.routes.length > 1 ? "git-branch" : n.routes.length ? "square-check" : "flag")} ${String(i + 1).padStart(2, "0")} · ${!i ? "Start" : n.routes.length > 1 ? "Decision" : n.routes.length ? "Action" : "Finish"}</small>
 <strong>${esc(n.title)}</strong><span>${esc(n.owner)}</span></button><button class="stepPlus" data-act="flowInsert:${i}" title="Insert step after ${i + 1}" style="left:${flowPositions[i][0] + 258}px;top:${flowPositions[i][1] + 79}px">+</button>`,
      )
      .join("");
  paint();
  if (center) stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2;
  stage.onpointerdown = (e) => {
    if (e.target.closest(".stepPlus")) return;
    const node = e.target.closest(".stepCard");
    flowDrag = {
      i: node ? Number(node.dataset.step) : -1,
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
    stage.setPointerCapture(e.pointerId);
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
  stage.onpointerup = stage.onpointercancel = () => {
    flowDrag = null;
    if (!flowDraft)
      localStorage.setItem(processLayoutKey(), JSON.stringify(flowPositions));
  };
}
function flowPanel() {
  const side = $(".flowSide"),
    n = steps()[activeStep];
  if (!side) return;
  let issues = checkPaths(steps());
  const report = flowReview
    ? `<details open><summary>Audit · ${flowReview.findings.length} findings</summary>${markdown(flowReview.summary)}${findings(flowReview.findings)}${btn("flowAudit", "Refine proposal", "sparkles")}</details>`
    : "";
  side.innerHTML =
    (s.pending["docs/PROCESS.md"]
      ? btn(
          "page:Changes",
          "Review pending process edit",
          "git-pull-request",
          "notice",
        )
      : "") +
    '<details class="scope"><summary>Intent and routing</summary>' +
    ["intent", "use", "skip", "handoff"]
      .map(
        (k, i) =>
          "<p><b>" +
          ["Intent", "Use when", "Skip when", "Handoff"][i] +
          "</b> · " +
          esc(processSettings()[k]) +
          "</p>",
      )
      .join("") +
    "</details>" +
    (studio?.history.length
      ? "<details open><summary>Creator notes</summary>" +
        markdown(studio.history.at(-1).answer) +
        "</details>"
      : "") +
    report +
    (issues.length
      ? '<details><summary class="warn">' +
        issues.length +
        " path issues</summary>" +
        findings(issues) +
        "</details>"
      : "") +
    '<div class="heading"><h3>Step ' +
    (activeStep + 1) +
    '</h3><div class="spacer"></div>' +
    (steps().length > 1
      ? btn("flowRemove", "Remove", "trash-2", "danger")
      : "") +
    "</div>" +
    field("title", "Step name", n.title) +
    field("owner", "Owner", n.owner, "input", 'list="owners"') +
    '<datalist id="owners">' +
    s.p.team.map((a) => "<option>" + esc(a.name) + "</option>").join("") +
    "</datalist>" +
    field("detail", "Instructions", n.detail, "area") +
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
    "</div>";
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
    rememberCreator();
    drawFlow();
  };
  paint();
}
function editFlow() {
  if (!flowDraft) {
    flowDraft = structuredClone(selectedProcess().flow);
    const holder = document.createElement("div");
    holder.innerHTML = processView();
    $(".flowTop").replaceWith(holder.querySelector(".flowTop"));
    paint();
  }
  return flowDraft;
}
function renderProcess() {
  rememberCreator();
  main.className = "processPage";
  main.innerHTML = processView();
  drawFlow(true);
  flowPanel();
  paint();
}
function resetFlow() {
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
  document
    .querySelector(".stepCard.current")
    ?.scrollIntoView({ block: "nearest", inline: "nearest" });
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
  if (key === "flowSelect") {
    activeStep = +id;
    drawFlow();
    flowPanel();
    return;
  }
  if (key === "flowDiscard") {
    if (studio) localStorage.removeItem(creatorKey());
    const prev = processIndex;
    resetFlow();
    processIndex = prev < specs().length ? prev : 0;
    renderProcess();
    return;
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
            "</ol><p>Preview replaces the current draft. Files change only when you save.</p>",
          "Preview chart",
          () => {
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
    if (issues.length) return modal("Resolve path issues", findings(issues));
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
        "<p>Only docs/PROCESS.md will change. You can restore this version from Activity.</p>" +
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
          if (!request.remove)
            localStorage.setItem(
              processLayoutKey(),
              JSON.stringify(flowPositions),
            );
          else
            for (let j = processIndex; j < specs().length; j++)
              localStorage.removeItem("flow-" + s.id + "-" + j);
          if (studio) localStorage.removeItem(creatorKey());
          resetFlow();
          apply(state);
          processIndex = request.remove ? 0 : request.index;
          flowPositions = [];
          renderProcess();
          toast("Process saved");
        },
        btn("flowAudit", "Audit with Codex", "sparkles"),
      );
    });
  }
  if (["flowArrange", "flowPlus", "flowMinus", "flowReset"].includes(key)) {
    if (key === "flowArrange") {
      flowLayout();
      localStorage.removeItem(processLayoutKey());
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
  const list = editFlow();
  if (key === "flowRemove") {
    const index = activeStep;
    return modal(
      "Remove step?",
      "Incoming paths will follow this step’s outgoing paths. Check branch conditions before saving.",
      "Remove",
      () => {
        const routes = list[index].routes;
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
  if (key === "flowCut") list[activeStep].routes.splice(+id, 1);
  if (key === "flowLink")
    list[activeStep].routes.push({ to: activeStep ? 1 : 2, when: "Condition" });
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
    if (branch) parent.routes.push({ to: at + 1, when: "Condition" });
    else parent.routes = [{ to: at + 1, when: "Next" }];
    activeStep = at;
  }
  flowPositions = [];
  renderProcess();
  focusStep();
}
