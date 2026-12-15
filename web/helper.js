function visibleTeam() {
  if (page !== "Team" || $(".teamConflict")) return null;
  const stack = shownStack();
  return {
    project: s.id,
    rev: s.rev,
    stackId: stack.id,
    name: stack.name,
    active: isActive(),
    draft: hasTeamDraft(),
    selectedId: selected,
    team: structuredClone(currentTeam()),
  };
}
function teamMatches(ctx) {
  const now = visibleTeam();
  return (
    now &&
    now.project === ctx.project &&
    now.stackId === ctx.stackId &&
    now.rev === ctx.rev &&
    sameTeamData(now.team, ctx.team)
  );
}
function teamLabel(ctx) {
  const role = ctx.team.find((a) => a.id === ctx.selectedId);
  return [
    ctx.name,
    ctx.active ? "Active" : "Preview",
    ctx.draft ? "Browser draft" : "Saved stack",
    role?.name,
  ]
    .filter(Boolean)
    .join(" · ");
}
const helperJobs = new Map();
function teamHelper(previous, error = "") {
  const ctx = visibleTeam();
  if (!ctx) return toast("Resolve the earlier team draft first.");
  const key = "tenet-helper:" + teamKey();
  const pending = helperJobs.get(key) || readTeamState(key, null);
  if (pending) return runHelper(pending, false);
  const leads = ctx.team.filter((a) => !a.multi);
  const picked = ctx.team.find((a) => a.id === ctx.selectedId);
  const reports = (id) => ctx.team.filter((a) => a.parent === id);
  const leadId =
    previous?.leadId ||
    (picked && reports(picked.id).length
      ? picked.id
      : picked?.parent || leads.find((a) => !a.parent).id);
  modal(
    "Team Helper",
    '<div class="helperIntro"><small>' +
      esc(teamLabel(ctx)) +
      "</small>" +
      select(
        "leadId",
        "Start with",
        leads.map((a) => [a.id, a.name || "Unnamed role"]),
        leadId,
      ) +
      select(
        "mode",
        "What should we draft?",
        [
          ["align", "Write instructions for direct reports"],
          ["build", "Build or expand this team"],
        ],
        previous?.mode || (reports(leadId).length ? "align" : "build"),
      ) +
      '<div id="helperScope"></div><label>What should this team accomplish?<textarea name="goal" rows="4" placeholder="Describe the outcome, tools or constraints…">' +
      esc(previous?.goal) +
      "</textarea></label>" +
      "<p>AI reads this stack, including unsaved instructions, and relevant project documents. Review prompts and choose models before updating your draft.</p></div>",
    "Draft with AI",
    (data) => {
      const lead = leads.find((a) => a.id === data.leadId);
      const align = data.mode === "align";
      if (!teamMatches(ctx))
        throw Error("The stack changed. Reopen Team Helper.");
      if (!align && !data.goal.trim())
        throw Error("Describe what the team should accomplish.");
      if (align && !reports(lead.id).length)
        throw Error("Choose a lead with direct reports or build a team.");
      if (reports(lead.id).some((a) => !a.name.trim()))
        throw Error("Name the direct reports on the canvas first.");
      const job = {
        ...data,
        job: crypto.randomUUID(),
        visibleTeam: { ...ctx, leadId: lead.id, mode: data.mode },
        question:
          (align
            ? "Write complete instructions for every direct report of " +
              lead.name +
              ". Match the format and relevant constraints of the lead. Preserve its instructions and the exact roster. "
            : "Build a focused team under " +
              lead.name +
              ". Propose the roles, reporting lines and complete instructions needed for this outcome. Keep existing roles. ") +
          data.goal,
      };
      helperJobs.set(key, job);
      try {
        localStorage.setItem(key, JSON.stringify(job));
      } catch {}
      runHelper(job, true);
    },
  );
  const form = dialog.querySelector("form");
  const { mode, goal } = form.elements;
  function scope() {
    const lead = leads.find((a) => a.id === form.elements.leadId.value);
    const workers = reports(lead.id);
    mode.options[0].disabled = !workers.length;
    if (!workers.length) mode.value = "build";
    const align = mode.value === "align";
    goal.required = !align;
    goal.placeholder = align
      ? "Optional · Match the lead’s format and tailor each role to its responsibilities."
      : "For example, design and test an accessible checkout with a small team.";
    $("#helperScope").innerHTML =
      (align
        ? "<strong>" +
          workers.length +
          " direct report" +
          (workers.length === 1 ? "" : "s") +
          "</strong><p>" +
          workers.map((a) => esc(a.name || "Unnamed role")).join(" · ") +
          "</p>"
        : "<strong>Keep the existing tree</strong><p>AI can add roles and fill instruction gaps. New workers start with inherited settings.</p>") +
      "<details><summary>" +
      esc(lead.name) +
      " · Lead instructions</summary><pre>" +
      esc(lead.prompt || "No instructions yet. Include your goals below.") +
      "</pre></details>";
  }
  form.onchange = scope;
  scope();
  $("#error").textContent = error;
  goal.focus();

  function runHelper(job, launch) {
    modal(
      "Team Helper",
      '<div class="helperProgress">' +
        workBubble("Drafting roles and instructions…") +
        "<p>Reopen Team Helper on this stack to resume. Your draft stays unchanged until you apply the proposal.</p></div>",
    );
    trackJob($(".helperProgress"), job, launch ? "startChat" : "", (state) => {
      helperJobs.delete(key);
      localStorage.removeItem(key);
      if (state.state !== "ready") return teamHelper(job, state.message);
      const result = state.result;
      if (!hasTeamPlan(result.teamPlan))
        return teamHelper(
          job,
          result.answer || "No changes proposed. Refine your goal.",
        );
      reviewHelper(job.visibleTeam, result, () => teamHelper(job));
    });
  }
}
function hasTeamPlan(plan) {
  return plan && (plan.additions.length || Object.keys(plan.updates).length);
}
function reviewHelper(ctx, result, back, done) {
  if (!teamMatches(ctx))
    return modal(
      "Team draft changed",
      "<p>Return to " +
        esc(ctx.name) +
        " and request a fresh proposal. Your latest edits are intact.</p>",
    );
  const { updates, additions } = result.teamPlan;
  const next = structuredClone([...ctx.team, ...additions]);
  const changed = next.filter(
    (a) => Object.hasOwn(updates, a.id) || !ctx.team.some((t) => t.id === a.id),
  );
  for (const a of changed)
    if (Object.hasOwn(updates, a.id)) a.prompt = updates[a.id];
  modal(
    "Review team draft",
    '<div class="helperReview"><small>' +
      esc(ctx.name) +
      " · " +
      roleCount(changed) +
      " · Draft only</small>" +
      markdown(result.answer) +
      "<p>Check each prompt and model. Inherit uses the parent’s harness, model and thinking level. Apply this draft to see it on the canvas, then choose Review changes to save.</p>" +
      changed
        .map((a, i) => {
          const old = ctx.team.find((t) => t.id === a.id);
          const parent = next.find((t) => t.id === a.parent);
          return (
            '<section class="workerReview"><div class="workerTitle">' +
            avatar(a) +
            "<div><strong>" +
            esc(a.name) +
            "</strong><small>" +
            (old ? "Update" : "New role") +
            " · " +
            (parent ? "Reports to " + esc(parent.name) : "Active chat") +
            "</small></div></div>" +
            (old?.prompt
              ? "<details><summary>Current instructions</summary><pre>" +
                esc(old.prompt) +
                "</pre></details>"
              : "") +
            field(
              "instructions" + i,
              "Proposed instructions",
              a.prompt,
              "area",
              'rows="6"',
            ) +
            '<div class="workerModel">' +
            modelControls(a) +
            "</div></section>"
          );
        })
        .join("") +
      "</div>",
    "Apply to team draft",
    () => {
      if (!teamMatches(ctx))
        throw Error("Your draft changed. Ask for a new proposal.");
      if (
        changed.some(
          (a) => !a.prompt.trim() || !a.harness.trim() || !a.model.trim(),
        )
      )
        throw Error("Complete the instructions and model choices first.");
      dialog.close();
      hideRole();
      editing = { team: next };
      if (additions.length) {
        arrange();
        storeLayout();
      }
      updateTeam();
      if (additions.length && $("#stage")) fit();
      done?.();
      toast(
        $(".teamSave.failed")
          ? "Storage full · Keep this tab open and review changes."
          : "Team draft updated · Review changes to save",
      );
    },
    btn("helperBack", "Back", "arrow-left"),
  );
  dialog.querySelector("[data-act=helperBack]").onclick = back;
  dialog.querySelectorAll(".workerReview").forEach((card, i) => {
    const a = changed[i],
      controls = card.querySelector(".workerModel");
    card.querySelector("textarea").oninput = (e) => (a.prompt = e.target.value);
    controls.oninput = (e) => {
      const k = e.target.name;
      if (["model", "harness", "thinking"].includes(k)) a[k] = e.target.value;
    };
    controls.onchange = (e) => {
      if (changeModel(a, e.target.name, e.target.value)) {
        controls.innerHTML = modelControls(a);
        controls.querySelector('[name="' + e.target.name + '"]')?.focus();
      }
    };
  });
}

let draftToastTimer;
function teamSaveLabel() {
  return hasTeamDraft()
    ? "Draft saved in browser"
    : isActive()
      ? "Saved to project"
      : "Stack saved";
}
function teamSaveBadge() {
  return (
    '<small class="teamSave" role="status">' + teamSaveLabel() + "</small>"
  );
}
function showTeamSave(saved) {
  const badge = $(".teamSave");
  if (!badge) return;
  badge.classList.toggle("failed", !saved);
  badge.textContent = saved ? teamSaveLabel() : "Unsaved · storage full";
  badge.title = hasTeamDraft()
    ? "Review changes to save this stack. Only active stacks update project files."
    : "No unsaved team edits";
}
function scheduleDraftToast() {
  clearTimeout(draftToastTimer);
  const key = historyScope();
  draftToastTimer = setTimeout(() => {
    if (
      dialog.open ||
      !["Team", "Process"].includes(page) ||
      key !== historyScope()
    )
      return;
    if (page === "Team" && hasTeamDraft() && !$(".teamSave.failed"))
      toast("Team draft saved in this browser", true);
    if (page === "Process" && flowDraft && flowSaved)
      toast("Process draft saved in this browser", true);
  }, 850);
}
