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
 ${isActive() ? "" : btn("stackActivate:" + a.id, "Activate", "check", "primary")}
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
async function activateStack(row) {
  const op = { op: "activate", key: row.id };
  const id = s.id,
    rev = s.rev;
  const preview = await api("stackPreview", op);
  if (id !== s.id || s.rev !== rev)
    return toast("Project changed. Preview the stack again.");
  modal(
    "Activate " + row.name + "?",
    "<p>Switch from " +
      esc(activeStack().name) +
      " to " +
      esc(row.name) +
      ". Future handoffs use this stack. Running chats keep their current settings.</p>" +
      preview.warnings
        .map((t) => '<p class="warn">' + esc(t) + "</p>")
        .join("") +
      "<p>Process and rules stay unchanged. Review any conflicts before delegating.</p>" +
      Object.entries(preview.changes)
        .map(
          ([f, d]) =>
            "<details><summary>" +
            esc(f) +
            "</summary>" +
            diff(d) +
            "</details>",
        )
        .join(""),
    "Activate stack",
    () => changeStack({ ...op, rev, preview: preview.changes }),
  );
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
