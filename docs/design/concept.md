# Tenet desktop · Approved B + C hybrid

The approved light and dark Team images supersede the earlier paper concept. Tenet uses a collapsible project rail, a single context bar, on-canvas controls and a floating editor. The working graph receives the full center area. The editor follows the selected role or step. Close it to see the entire map while keeping staged changes.

## Visual contract

- **Light** uses a white canvas, navy text, cobalt actions and selection, pale blue active navigation, and a quiet dotted grid. **Dark** uses a near-black canvas, graphite rail, lighter floating panels, white text and the same cobalt actions. The sun or moon control switches themes. Both the theme and desktop rail preference stay in this browser.
- **Layout** uses a 192–242 px rail, 70 px collapsed rail, 58–68 px context bar and fluid work area. The project switcher stays with navigation. Stack or workflow controls occupy the left of the context bar. Ask AI sits at the right. Handoff and Help remain available at the foot of the rail.
- **Typography and images** use bundled Inter, monospace diffs, Lucide controls, an outlined T mark and locally drawn pixel portraits. Node titles have more weight than the model line. Labels accompany state colors. Keep the real role count, hierarchy, stack, model and workflow even when they differ from example data in the images.
- **Small screens** use a menu, narrow editors and wrapping action groups. Team defaults to List for small initial viewports. Map remains available. A narrow import switches between outline, editor and guide.
- **Keyboard** supports a skip link, focus rings, native controls and dialogs, Escape to close contextual editors, the role picker or Alt+Up/Down to change roles, and labelled controls for operations that also support dragging. The rail collapses independently of project data. Reduced motion disables transitions.

## Working surfaces

| Area | Implementation |
|---|---|
| Team | Select, pan, List and arrange tools sit on the canvas. Drag a node to position it. Click or drag a plus to add a report, or drag to an existing worker to reassign. The role editor includes parent, inheritance, harness, model, thinking, capacity where eligible, expandable instructions and AI assistance. The bottom bar counts edited roles and opens a field and file comparison. Changes to inactive stacks leave generated files untouched. |
| Process | The same tool positions and editor pattern handle owners, instructions, conditions and outgoing paths. The plus creates a step or connects a branch. Check paths, review the proposed Markdown, then save. The creator and process audit keep their own workflow-specific controls. |
| Rules and audits | An owner can inspect scope, wording and reason on one row. Manual edits and deletions get a file preview. Audit separates proposals from follow-up findings and shows source coverage. Selected edits get a server-generated rules diff. Stale or conflicting reports cannot publish. |
| Files | Managed documents and references are grouped separately. The reader identifies pending edits and links to source editors and Ask AI. Archive names remain available for imports. |
| Review | The rail count combines outside file changes, saved team and process drafts, a current chat proposal and selected edits in the active audit. The page separates those categories and routes each draft to its own editor. Approval of an external change covers the entire file. |
| History | Expand a revision to inspect affected paths and diffs, then compare or restore an available snapshot. New history titles distinguish manual rules, audit approvals, chat approvals and brief edits. Restoring creates a new revision. |
| Project menu and Handoff | Choose an existing project, copy its folder path, import, or start a new Solo, Lean or Studio project. The new-project form saves locally. A Codex plan is optional and editable. Handoff uses the approved prompt and warns about outside changes. |
| Import and Ask AI | Distinguish advice, proposed text, draft application and writing a copy. Review the selected documents, edit the guide draft, inspect proposal diffs and use undo before further edits. Import creates a separate working folder. Chat shows when a single correction includes other pending lines and requires whole-file approval. |

## Recovery and limits

Team browser drafts are scoped to one stack in one project. Process drafts use a project revision. Incompatible drafts remain inspectable for manual recovery. Existing map coordinates are read and adjusted for taller cards. Temporary browser data can be lost if storage is cleared. The project-level History contains revisions and diffs. Chat conversations and detailed audit reports stay browser-local.

The floating editor can obscure a nearby node. Use its role picker, keyboard switching, or close it before selecting another node. The design does not add a cross-project transaction queue, runtime agent launching, or a new cloud service.

## Verification

Run `python -m unittest discover` with disposable storage. The optional `node tests/ui-smoke.cjs` needs Node, Playwright and Chromium, with Python on PATH. Set `TENET_BROWSER=chrome` to use installed Chrome. The script creates temporary storage, a synthetic import source and an ephemeral loopback server. It exercises both themes, saved draft navigation and reload, file reviews, rule preview backtracking, history, chat input, project creation and manual mobile import. It disables Codex. Live AI quality, native folder dialogs and assistive technology require separate checks.
