// Keep draft history separate from approved file versions. Each browser tab
// has its own timeline, valid only while its current snapshot still matches.
let timeline = null;
function historyButtons() {
  return (
    btn("editUndo", "", "undo-2", "", "Undo (Ctrl/⌘ Z)") +
    btn("editRedo", "", "redo-2", "", "Redo (Ctrl/⌘ Shift Z)")
  );
}
function historyScope() {
  return (
    "tenet-edits:" +
    JSON.stringify([
      s.id,
      s.rev,
      page,
      page === "Team" ? shownStack().id : processIndex,
    ])
  );
}
function editorSnapshot() {
  return page === "Team"
    ? { team: currentTeam(), positions }
    : { flowDraft, draftSpec, flowPositions, flowReview, priorChart };
}
function historyEnabled() {
  return page === "Team"
    ? !$(".teamConflict")
    : page === "Process" &&
        !studio?.job &&
        (flowDraft || (!studio && !hasProcessDraft()));
}
function historyControls() {
  const ready = historyEnabled() && timeline?.key === historyScope();
  for (const [action, list] of [
    ["editUndo", "past"],
    ["editRedo", "future"],
  ]) {
    const button = main.querySelector('[data-act="' + action + '"]');
    if (button) button.disabled = !ready || !timeline[list].length;
  }
}
function saveTimeline() {
  historyControls();
  const { key, past, future, current } = timeline;
  try {
    // Keep a bounded reload cache. If storage fills, retain the live history.
    for (let limit = 40; limit; limit = Math.floor(limit / 2)) {
      const raw = JSON.stringify({
        past: past.slice(-limit),
        future: future.slice(-limit),
        current,
      });
      if (raw.length <= 600000) {
        try {
          sessionStorage.setItem(key, raw);
          return;
        } catch {
          /* Try fewer snapshots. */
        }
      }
    }
    sessionStorage.removeItem(key);
  } catch {
    /* Session storage may be unavailable. */
  }
}
function startTimeline() {
  if (!historyEnabled()) {
    timeline = null;
    return historyControls();
  }
  const key = historyScope(),
    current = editorSnapshot();
  if (timeline?.key === key && sameTeamData(timeline.current, current))
    return historyControls();
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(key));
  } catch {}
  const match = saved && sameTeamData(saved.current, current);
  timeline = {
    key,
    past: match ? saved.past : [],
    future: match ? saved.future : [],
    current: structuredClone(current),
  };
  historyControls();
}
function clearTimeline() {
  try {
    sessionStorage.removeItem(historyScope());
  } catch {}
  timeline = null;
}
function recordEdit(input) {
  if (!historyEnabled()) return historyControls();
  if (timeline?.key !== historyScope()) return startTimeline();
  const next = editorSnapshot();
  if (sameTeamData(next, timeline.current)) return historyControls();
  appendSnapshot(timeline, next, input);
  saveTimeline();
  scheduleDraftToast();
}
function appendSnapshot(history, next, input) {
  const now = performance.now();
  const field = input?.matches("textarea,input") ? input : null;
  if (!field || history.field !== field || now - history.time > 900) {
    history.past.push(history.current);
    if (history.past.length > 40) history.past.shift();
  }
  history.time = now;
  history.field = field;
  history.future = [];
  history.current = structuredClone(next);
}
function travelEdits(redo) {
  if (
    dialog.open ||
    !historyEnabled() ||
    timeline?.key !== historyScope() ||
    drag ||
    flowDrag
  )
    return;
  const from = redo ? timeline.future : timeline.past;
  if (!from.length) return;
  const before = timeline.current;
  (redo ? timeline.past : timeline.future).push(before);
  timeline.current = from.pop();
  timeline.field = null;
  const target = structuredClone(timeline.current);
  if (page === "Team") {
    const restored = target.team.find(
      (a) => !before.team.some((b) => b.id === a.id),
    );
    const focus = restored?.id || selected;
    roleSize.disconnect();
    $("#inspector")?.remove();
    selected = null;
    editing = { team: target.team };
    positions = target.positions;
    storeLayout();
    if (target.team.some((a) => a.id === focus)) openEditor(focus);
    else {
      updateTeam();
      hideRole();
    }
  } else {
    const oldSteps = steps();
    ({ flowDraft, draftSpec, flowPositions, flowReview, priorChart } = target);
    if (studio && draftSpec) studio.spec = draftSpec;
    if (!flowDraft && !studio) {
      localStorage.removeItem(creatorKey());
      renderRail();
      storeProcessLayout();
    }
    if (steps().length > oldSteps.length) {
      const at = steps().findIndex(
        (n) =>
          !oldSteps.some((o) => o.title === n.title && o.detail === n.detail),
      );
      if (at >= 0) activeStep = at;
    }
    activeStep = Math.min(activeStep, steps().length - 1);
    renderProcess();
    if (flowEditorOpen) focusStep();
  }
  saveTimeline();
  toast(redo ? "Change redone" : "Change undone");
}
document.addEventListener("keydown", (e) => {
  if (
    e.defaultPrevented ||
    e.isComposing ||
    e.altKey ||
    !(e.ctrlKey || e.metaKey) ||
    dialog.open ||
    main.inert ||
    !timeline ||
    !["Team", "Process"].includes(page)
  )
    return;
  const key = e.key.toLowerCase();
  if (key !== "z" && key !== "y") return;
  if (
    e.target.matches("input,textarea,[contenteditable]") &&
    !e.target.closest("#editor,.flowSide")
  )
    return;
  e.preventDefault();
  travelEdits(key === "y" || e.shiftKey);
});
