let viewedStack = null,
  libraryState = null;
const activeStack = () => ({
  ...s.p.stack,
  id: s.p.stack?.id || "main",
  name: s.p.stack?.name || "Project team",
  team: s.p.team,
});
const projectStacks = () => [activeStack(), ...(s.p.alternates || [])];
const shownStack = () =>
  projectStacks().find((row) => row.id === viewedStack) || activeStack();
const isActive = () => shownStack().id === activeStack().id;
const stackTeam = () => shownStack().team;
const roleCount = (team) =>
  team.length + " role" + (team.length === 1 ? "" : "s");
const slotLabel = (a) =>
  a.limit ? "Multi-agent · Max " + a.limit : "Multi-agent · Flexible";
const stackSummary = (team) => {
  const count = team.filter((a) => a.multi).length;
  return team.length === 1
    ? "Solo · No delegation"
    : roleCount(team) +
        (count
          ? " · " + count + " multi-agent slot" + (count === 1 ? "" : "s")
          : "");
};
function stackBar() {
  const a = shownStack();
  return `<div class="stackBar"><button class="stackSelect" data-act="stacks" title="Manage team stacks"><strong>${esc(a.name)}</strong>${icon("chevron-down")}</button>
 <span class="stackStatus ${isActive() ? "live" : ""}">${isActive() ? "Active" : "Preview"}</span>
 ${isActive() ? btn("stackActivate:" + a.id, "Align docs", "refresh-cw") : btn("stackActivate:" + a.id, "Activate", "check", "primary")}
 </div>`;
}
function uniqueTitle(name, items = projectStacks()) {
  let choice = name.slice(0, 64),
    i = 2;
  while (items.some((r) => r.name.toLowerCase() === choice.toLowerCase()))
    choice = name.slice(0, 56) + " " + i++;
  return choice;
}
function showStack(id) {
  if (!checkpointTeam()) throw Error("Review team changes before switching.");
  closeEditor();
  viewedStack = id;
  dialog.close();
  draw();
}
async function changeStack(data) {
  if (!checkpointTeam()) throw Error("Review team changes first.");
  const result = await api("stack", data);
  closeEditor();
  viewedStack = result.selectedStack;
  apply(result);
  toast(
    data.op === "activate"
      ? "Active stack and project files updated"
      : data.op === "delete"
        ? "Stack deleted"
        : isActive()
          ? "Stack saved"
          : "Saved as an inactive stack",
  );
}
function stackManager() {
  const drafts = savedTeamDrafts();
  modal(
    "Team stacks",
    "<p>Open any stack to edit it. Only the active stack appears in project files. Copies and library templates use the saved version.</p>" +
      projectStacks()
        .map(
          (
            row,
          ) => `<div class="stackRow"><button type="button" data-act="stackView:${row.id}" class="stackOpen"><strong>${esc(row.name)}</strong><small>${stackSummary(row.team)}${drafts.some((d) => d.id === row.id) ? " · Draft" : ""}</small></button>
 ${row.id === activeStack().id ? '<span class="stackStatus live">Active</span>' : btn("stackActivate:" + row.id, "Activate")}
 ${btn("stackRename:" + row.id, "", "pencil", "flat", "Rename stack")}
 ${btn("stackCopy:" + row.id, "", "copy", "flat", "Duplicate stack")}
 ${row.id === activeStack().id ? "" : btn("stackDelete:" + row.id, "", "trash-2", "danger flat", "Delete stack")}</div>`,
        )
        .join("") +
      '<div class="actions">' +
      btn("stackPublish", "Save to library", "star", "flat") +
      btn("stackLibrary", "Library", "library") +
      btn("stackNew", "New stack", "plus", "primary") +
      "</div>",
  );
}
const presets = [
  [
    "solo",
    "Solo",
    "One agent handles all work and checks. No delegation.",
    "user",
  ],
  [
    "efficiency",
    "Token efficiency",
    "A DeepSeek builder slot with a two-worker cap and a separate Astra reviewer.",
    "leaf",
  ],
  [
    "allout",
    "All out",
    "Three leads, specialist roles and elastic developer, designer and testing teams.",
    "zap",
  ],
  [
    "copy",
    "Duplicate current",
    "Start from the team currently on the canvas.",
    "copy",
  ],
];
function newStack() {
  modal(
    "New stack",
    "<p>Choose a starting point. All roles and model settings are editable. Model costs and availability depend on your account.</p>" +
      presets
        .map(
          ([key, name, info, ic]) =>
            `<button type="button" class="preset" data-act="stackPreset:${key}">${icon(ic)}<div><strong>${name}</strong><small>${info}</small></div>${icon("chevron-right")}</button>`,
        )
        .join("") +
      btn("stackLibrary", "Use saved stack", "library", "project"),
  );
}
function nameStack(source, row) {
  const name =
    source === "copy"
      ? row.name + " copy"
      : source === "library"
        ? row.name
        : presets.find((r) => r[0] === source)[1];
  modal(
    "Create team stack",
    field("name", "Stack name", uniqueTitle(name)) +
      "<p>Opens as an inactive copy. The project’s current instructions stay in place until you activate it.</p>",
    "Create stack",
    (data) =>
      changeStack({
        ...data,
        op: "add",
        source,
        key: row?.id,
        libraryRev: libraryState?.rev,
      }),
  );
}
async function activateStack(row, draftRequest = null, clarification = "") {
  const op = {
    op: "activate",
    key: row.id,
    id: s.id,
    rev: s.rev,
    ...draftRequest,
  };
  const current = activeStack().id === row.id;

  const review = async (edits, questions = [], parts = 1) => {
    const preview = await api("stackPreview", { ...op, edits });
    if (s.id !== op.id || s.rev !== op.rev)
      throw Error("Project changed. Review again.");
    const rows = Object.entries(preview.changes);
    const issues = [...questions, ...preview.warnings];
    const blocked = questions.length || (!edits && preview.warnings.length);
    modal(
      "Review " + row.name,
      destination() +
        (draftRequest ? roleDiff(stackTeam(), draftRequest.team) : "") +
        "<p>" +
        (edits
          ? parts > 1
            ? "Review complete · All " + parts + " parts combined below."
            : "AI reviewed the tracked documents."
          : "Local check only. Prose and rules were not rewritten.") +
        " Running chats need to reread the files.</p>" +
        issues.map((t) => '<p class="warn">' + esc(t) + "</p>").join("") +
        (blocked
          ? "<p>Resolve these questions or restrictions before switching. No files changed.</p>" +
            (s.codex
              ? field(
                  "feedback",
                  "How should the team handle this?",
                  clarification,
                  "area",
                )
              : "")
          : "") +
        (rows.length
          ? "<h3>" + rows.length + " files will change together</h3>"
          : "<p>No file changes proposed.</p>") +
        rows
          .map(
            ([f, d]) =>
              "<details><summary>" +
              esc(f) +
              "</summary>" +
              diff(d) +
              "</details>",
          )
          .join(""),
      blocked && s.codex
        ? "Revise with AI"
        : blocked || (!rows.length && current)
          ? ""
          : current
            ? "Save aligned files"
            : "Activate and save files",
      async (data) => {
        if (blocked) return activateStack(row, draftRequest, data.feedback);
        const request = {
          ...op,
          edits,
          preview: preview.digest || preview.changes,
        };
        if (!draftRequest) return changeStack(request);
        if (!editing || !sameTeamData(editing.team, request.team))
          throw Error("Team changed. Review again.");
        const state = await api("stack", request);
        storeLayout();
        discardTeam();
        apply(state);
        toast("Team and aligned documents saved");
      },
    );
  };
  modal(
    current ? "Align project documents" : "Activate " + row.name + "?",
    destination() +
      (clarification ? "<p>" + esc(clarification) + "</p>" : "") +
      "<p>Check every process, rule, brief and tracked reference against " +
      esc(row.name) +
      ". Review the exact edits before anything is saved.</p>" +
      (s.codex
        ? "<p>AI review sends these documents and the selected team to your Codex account. Large projects use multiple requests. You review all changes together.</p><details><summary>Documents in scope</summary><pre>" +
          esc(Object.keys(s.docs).join("\n")) +
          "</pre></details>"
        : "<p>Codex unavailable. Local mode updates generated files and known process owners only.</p>"),
    s.codex ? "Prepare aligned changes" : "Preview local changes",
    async () => {
      if (!s.codex) return review();
      modal(
        "Aligning documents",
        '<div id="alignmentProgress">' +
          workBubble("Checking team references and assignments…") +
          "</div><p>Keep this window open to review the proposal. No files have changed.</p>",
      );
      trackJob(
        $("#alignmentProgress"),
        { ...op, feedback: clarification, job: crypto.randomUUID() },
        "alignTeam",
        async (state) => {
          try {
            if (state.state === "failed") throw Error(state.message);
            await review(
              state.result.edits,
              state.result.unresolved,
              state.result.parts,
            );
          } catch (e) {
            modal(
              "Could not align documents",
              "<p>" + esc(e.message) + "</p><p>No changes saved.</p>",
              "Try again",
              () => activateStack(row, draftRequest, clarification),
            );
          }
        },
      );
    },
    s.codex ? btn("localStack", "Local preview only") : "",
  );
  const local = dialog.querySelector('[data-act="localStack"]');
  if (local)
    local.onclick = async (e) => {
      e.stopPropagation();
      try {
        await review();
      } catch (error) {
        dialog.querySelector("#error").textContent = error.message;
      }
    };
}
async function library() {
  libraryState = await api("library");
  const rows = [...libraryState.items].sort(
    (a, b) =>
      Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name),
  );
  modal(
    "Stack library",
    "<p>Shared across your local projects. Adding a stack creates an independent copy. Stars pin favorites to the top.</p>" +
      (rows
        .map(
          (
            row,
          ) => `<div class="stackRow">${btn("stackStar:" + row.id, "", "star", row.favorite ? "pinned flat" : "flat", row.favorite ? "Unfavorite" : "Favorite")}
 <div class="stackOpen"><strong>${esc(row.name)}</strong><small>${stackSummary(row.team)}</small></div>
 ${btn("stackUse:" + row.id, "Use", "plus")}
 ${btn("stackUpdate:" + row.id, "", "refresh-cw", "flat", "Replace with current team")}
 ${btn("stackForget:" + row.id, "", "trash-2", "flat danger", "Remove from library")}</div>`,
        )
        .join("") ||
        "<article>No saved teams yet. Save your current stack to reuse it in another project.</article>") +
      btn("stackPublish", "Save current stack", "star", "primary project"),
  );
}
async function editLibrary(data) {
  libraryState = await api("libraryEdit", {
    ...data,
    libraryRev: libraryState.rev,
  });
  await library();
}
async function stackAction(key, id) {
  const row = projectStacks().find((t) => t.id === id),
    item = libraryState?.items.find((t) => t.id === id);
  if (key === "stacks") return stackManager();
  if (
    ["stackDelete", "stackActivate"].includes(key) &&
    savedTeamDrafts().some((d) => d.id === id)
  )
    return modal(
      "Unfinished team draft",
      "<p>Review or discard the edits to " +
        esc(row.name) +
        " before continuing.</p>",
      "Open draft",
      () => showStack(id),
    );
  if (key === "stackNew") return newStack();
  if (key === "stackView") return showStack(id);
  if (key === "stackPreset") return nameStack(id, shownStack());
  if (key === "stackCopy") return nameStack("copy", row);
  if (key === "stackActivate") return activateStack(row);
  if (key === "stackRename")
    return modal(
      "Rename stack",
      field("name", "Stack name", row.name) +
        (id === activeStack().id
          ? "<p>This updates the active stack name in the project documents.</p>"
          : ""),
      "Rename",
      (data) => changeStack({ op: "rename", key: id, ...data }),
    );
  if (key === "stackDelete")
    return modal(
      "Delete " + row.name + "?",
      "This removes the inactive stack from this project. Library copies stay available.",
      "Delete",
      () => changeStack({ op: "delete", key: id }),
    );
  if (key === "stackLibrary") return library();
  if (key === "stackUse") return nameStack("library", item);
  if (key === "stackPublish") {
    libraryState = await api("library");
    const source = shownStack();
    return modal(
      "Save to library",
      field(
        "name",
        "Library name",
        uniqueTitle(source.name, libraryState.items),
      ) +
        "<p>Saves role prompts, reporting lines, worker limits and model choices. Check prompts for project-specific details before reuse.</p>",
      "Save favorite",
      (data) => editLibrary({ op: "publish", key: source.id, ...data }),
    );
  }
  if (key === "stackStar") return editLibrary({ op: "star", key: id });
  if (key === "stackUpdate")
    return modal(
      "Replace " + item.name + "?",
      "Update this library template with " +
        esc(shownStack().name) +
        " from the canvas. Existing project copies are unaffected.",
      "Replace template",
      () => editLibrary({ op: "update", key: id, source: shownStack().id }),
    );
  if (key === "stackForget")
    return modal(
      "Remove saved template?",
      "Remove " +
        esc(item.name) +
        " from your library. Existing project copies are unaffected.",
      "Remove",
      () => editLibrary({ op: "remove", key: id }),
    );
}
function slotControls(a, team) {
  if (!a.parent || team.some((other) => other.parent === a.id)) return "";
  return (
    '<div id="slot">' +
    select(
      "slotType",
      "Worker type",
      [
        ["single", "Single agent"],
        ["multi", "Multi-agent slot"],
      ],
      a.multi ? "multi" : "single",
    ) +
    '<div id="capacity" ' +
    (a.multi ? "" : "hidden") +
    '><label>Max concurrent workers · Optional<input name="limit" type="number" min="1" step="1" max="9007199254740991" value="' +
    esc(a.limit) +
    '" placeholder="No stack limit"></label><p>Each instance uses this prompt and model. With a limit, the lead must queue work and dispatch it as workers finish.</p></div></div>'
  );
}
