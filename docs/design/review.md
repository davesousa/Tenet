# Tenet design review · Pre-build findings

**Historical review at `2493265`.** The [approved B + C hybrid](concept.md) supersedes the original visual direction and approval plan. The implemented design keeps review next to the relevant editor and adds a shared Review page for resuming work. The findings below explain the problems that informed it.

**Recommendation** — Keep the graph as the front door. Move publication into a single Review destination. Owners should be able to answer three questions at any point. What has changed on disk? What can I leave and resume? Why did this instruction become a rule?

The [coverage matrix](coverage.md) records the original interactions and recovery goals.

## Findings in priority order

1. **A line-level decision can resolve an entire file.** The [Changes capture](../images/changes.png) highlights a broad new rule in green. A warning appears above it, but the file's provenance and consequences sit apart from the action. In `web/assistant.js` and `server.py`, a correction can incorporate unrelated pending changes. Name the full file in the approval step, show every affected hunk and identify external text as already present. A diff color must never imply consent.
2. **“Saved locally” cannot describe all these states.** In `web/app.js` this is a scan control. The [guide](../guide.md) describes temporary Team and manual Process drafts, resumable interviews, browser-only audit reports, background jobs and version snapshots. Put the storage location and recovery action beside the work. Draft persistence failure needs a visible exit guard. Preserve an earlier draft before replacing it with AI output.
3. **The editing target moves.** The [Team capture](../images/team.png) communicates hierarchy well, but three bands of controls precede the canvas. In `web/canvas.js` opening the editor can change view and scale. A tiny zoomed port carries multiple commands. The [Process capture](../images/process.png) already shows the stronger pattern of chart and editor side by side. Keep that pairing for both graphs, stabilize the viewport, and make all connection actions available at normal text size.
4. **Evidence is scattered.** The audit already separates edits from follow-ups and shows unchanged findings. Preserve that distinction. Browser reports, conversations and timestamped file history have different lifetimes. A project decision should survive clearing a report. Store a minimal cited excerpt, rationale and resulting revision with the approved history. For older records, show “Reason unavailable” and avoid inventing an author.
5. **Import has two independent decisions per file.** A reference can be kept without sending its text to AI. Archive, reference and rewrite describe copy behavior. Show AI inclusion separately and freeze the destination in view. Keep the powerful selection-based guide, with a visible path from recommendation to proposed batch to draft to verified copy.

## Why this direction

| Reference or constraint | Preserve | Deliberate choice |
|---|---|---|
| Refero primary · [Runlayer](https://runlayer.com), “the paper instrument”, style `098bdde0-4ac6-4c99-adec-bd2842aa8fed` | Warm ground, dark ink, mono annotations, fine diagrams, closely ruled evidence | Use a single continuous working surface. Let real nodes, text and diffs carry the image. |
| Refero secondary · [Linear](https://linear.app), “instruments after midnight” and [Trigger.dev](https://trigger.dev), “neon workbench cinema” | Compact Inter hierarchy and alignment across adjacent panels | Leave their dark staging and bright effects out. Petrol is Tenet's proposed interaction color. |
| [n8n editor](https://refero.design/pages/5ab457ae-60a6-4ace-a6bf-8090d2a89adf) | Selected node next to editable details | One inspector shared across Team, Process and guided review. Preserve the graph while reading. |
| [GitHub review](https://refero.design/pages/4b64c360-ee73-4c4e-91e2-1c7a9b923f8b) | File index beside precise differences | Add approved and observed states. Stack prose comparisons where columns would truncate sentences. |
| [n8n import flow](https://refero.design/flows/9540) | Inspect structured data before completing creation | Show source, disposition, consent and destination before copy. |
| Taste Skill and Tenet assets | Real product content, shared edges, direct action labels, one visual system, visible focus and reduced motion | Keep local Inter and role portraits. Omit promotional page treatments. The approval images should show work in progress. |

Refero research used style descriptions, screen metadata and flow previews. These are design references, not usability studies. UX, UI and IA specialists reviewed the repository independently. Only the three linked surfaces have repository captures. Audit, guided import, dialogs and recovery were assessed from code and documentation. No live project, AI call, browser test, accessibility test or visual implementation was used to validate the proposal.

## Original validation plan

Approve the three frames as one direction before implementation. The main trade-off is an extra review step for simple edits. Keep that step short by opening the exact changed lines with the file action already visible. The persistent inspector also costs canvas width, so test the compact layout with a large team.

For a future prototype, ask an owner to edit two roles, leave and resume, explain which files activation affects, reject an unrelated disk edit, find the evidence behind a rule after deleting a local report, then apply and undo an import suggestion. Before every final action, ask which folder will change. A wrong answer signals that the design still needs work.
