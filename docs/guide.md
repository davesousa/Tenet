# Tenet user guide

[Back to Tenet](../README.md)

## Undo a draft edit

In Team or Process, use the curved arrows on the map toolbar or press **Ctrl+Z** to undo and **Ctrl+Shift+Z** or **Ctrl+Y** to redo. On Mac, use **⌘Z** and **⌘Shift+Z**. Undoing a deletion brings back the node, its settings and its connections. A new edit clears redo.

Each stack and process keeps up to 40 draft changes in the current tab. Tenet caches recent steps across reloads when browser storage allows. Saving or discarding ends that history. For changes already saved to files, use **History** to compare versions before restoring.

During import, the arrows beside the draft comparison toggle undo manual edits within the current section. Those steps last while the draft is open. Applying a new AI proposal starts a fresh edit history. **Undo AI edits** restores the previous proposal until the next manual change.

## First experiment

1. Open Atlas → Review. The sample deliberately turns a one-time design review into a blanket approval gate.
2. Choose **Ask AI** on the pending change. Ask for a recommendation. Try adding “Only the checkout screen needs one review before launch” and choose **Revise with Codex**. Inspect the final file and approve the wording you want.
3. Check Rules, Files and History. The broader proposal should survive only in the history. Try editing an agent's model and verify the team file.
4. Use the project selector to create a separate Lean project. Review the starter rules, role prompts and brief before copying Handoff into a fresh session.

Compare two similar tasks with and without this setup. Count wrong assignments, unnecessary approval stops, corrections and minutes spent managing the project. Keep a feature only if the time it saves justifies its upkeep.

## Workspace

Use the arrow beside Tenet to collapse the sidebar. The sun or moon switches between light and dark. Both settings stay in this browser. On narrow screens, open the menu for project navigation.

**Review** lists external edits already on disk separately from browser drafts, pending chat proposals and selected audit edits. Open an item to review it in context. Check the file preview carefully. Approving an external edit covers the entire file. **History** shows recorded revisions and comparisons. Clearing browser storage removes local drafts, chat and audit selections.

## Team stacks

Open the stack name in the Team toolbar and choose New stack. Start with Solo, Token efficiency, All out, a duplicate or a library copy. Click the current stack name to open, rename, duplicate or remove stacks. The active stack cannot be deleted. Preview stacks stay out of generated files. Save team on the active stack updates its documentation immediately.

Choose **Activate → Prepare aligned changes** when switching stacks, or **Align docs** on the current team. Changing the active reporting structure also opens this review. Tenet generates the entry point, team guide and handoff. Codex receives the selected team, previous role names, rules, brief, processes and tracked Markdown references to propose related edits. Check the scope list before sending. Outside edits to the six core documents appear before alignment. Review each difference and confirm whether to use the disk version or restore the approved one. Generated files can only be restored here, so preserve any outside text you need first. Other pending Markdown files stay out of the AI request and remain untouched in Review. If a pending reference contains team instructions, review it separately and align again. Large reviews run in numbered parts, each with the same team settings. A long document may span several requests. Keep the window open. Tenet combines all proposals before approval. If a part fails, no files are saved and retry starts a new review. Answer unresolved questions and review the exact file differences. Approval saves the changes together. AI can miss references. Local preview updates generated files and known owner assignments only. Running sessions need to reread the files. Existing projects keep their team and files until edited. Team snapshots are included in document versions. Save to library creates an independent, favorited template in .stacks.json under the local storage root. Reuse copies its role prompts and settings. Changes to one copy do not propagate. Layout is browser-local per project and stack.

- Solo instructs one agent to handle the work without delegation.
- Token efficiency starts with a two-worker DeepSeek builder slot and a separate Astra High reviewer. Account pricing and availability are not checked.
- All out starts with three leads and six specialist roles. Choose only the workers needed.
- To configure a pool, select a worker with no direct reports and choose Multi-agent slot. Leave the maximum blank for flexible capacity. A positive limit requires the lead to build a queue and dispatch work as slots become free. These are instructions for the external harness. Tenet does not launch workers or enforce concurrency at runtime.

## AI model and import recovery

All built-in AI actions request GPT-6.3 Astra with high reasoning through Codex CLI. This does not change the global CLI configuration, parent chat or worker preferences. The timeout for process creation, audits and import guidance is 15 minutes. Other AI calls retain the four-minute limit.

The browser saves one import draft, including selections, local paths, context and generated edits, in local storage. Resume it from Import existing project in the same browser or reload the wizard. During the AI review the local server keeps processing even if the browser disconnects. It stores a temporary job record and result in .imports until the browser receives it. A server restart during an unfinished review requires a retry. No retry is automatically billed. A completed import clears the draft. To abandon an idle draft, choose Discard draft from the resume screen. Avoid refreshing during the final copy step.

## Editing a team

- Click a card to open its floating editor. Expand Instructions for longer prompts. Click its **+** to add a worker or drag **+** onto empty space. Drag **+** onto an existing worker to change its parent. A loop is rejected.
- Drag the card itself to reposition it. Positions are saved locally in this browser per project. Scroll to zoom, drag the background to pan, and use Auto-arrange to reset the layout.
- If the editor covers another role, use the portrait menu or Alt+Up/Down to switch roles. Escape closes the editor. Resume drafts from **Review** in the same browser. Choose **Review changes** to compare role settings and file edits, then **Save team** to write the active team.
- New roots inherit the active chat settings. New workers inherit the immediate parent chat’s actual harness, model and thinking level. Explicit root preferences only describe a planned launch. Tenet neither launches nor switches T3 sessions.
- At page load the server reads model identifiers, display names and thinking choices from local T3 provider caches. A bundled catalog is available when local caches are absent. OpenCode is restricted to Vercel DeepSeek Pareto and Meta Muse Ember suggestions. Manual entry remains available. Catalog listings do not guarantee account access.
- **Improve with AI** sends the role name, notes, parent and direct report names to Codex. Review the draft, use or dismiss it, and save the team to publish the prompt to the team file.
- **Team Helper** starts with the visible stack. Select a lead and choose **Write instructions for direct reports** to match its format while preserving the lead and reporting lines. Choose **Build or expand this team** to add roles for a goal. Read or edit the proposed prompts and choose each worker’s harness, model and thinking level. **Apply to team draft** updates the canvas in one undoable action. **Review changes** saves the stack after confirmation. A preview stack stays inactive until you activate it.
- **Draft saved in browser** means the edits are stored locally in this browser. Saving an active team updates project files. Saving an inactive stack updates its saved configuration only.

## Ask AI and rule audits

Ask AI opens a browser-local conversation per project. Press Enter to send, Shift+Enter for a new line. Attach an optional tracked document, or open chat from Files or Review. Reopen Ask AI to resume a pending response. Clear chat removes the local conversation.

On Team, Ask AI and Team Helper also send the visible stack, selected role, reporting lines, model settings and unsaved instructions to Codex. The context label shows which stack is included. Ask for a team change and choose **Review team draft** to see the proposed instructions and model settings. If the stack changes before you apply a proposal, request a fresh one.

Tenet sends the question, project filenames, recent conversation, excerpts of current documents (up to 120,000 numbered characters), pending differences (up to 18,000 characters) and recent activity (up to 8,000 characters) to Codex. Attachments receive priority. Long references may be excerpted and keyword matches may miss relevant files. Review citations and distinguish pending edits from approved rules.

Request a specific correction to review a single rule, brief or legacy process line. Approval resolves the entire selected file including other pending lines shown in the preview. Named workflows use the process editor for structural changes. Advice alone never edits files.

Rules → Audit rules accepts an optional focus and optional reference documents. The AI receives the six approved documents, included references and corresponding pending differences. Local checks are available without AI. Reopen Audit rules to resume a running audit. Select suggested edits, review the proposed replacements or removals, then approve to save only the rule file. Resolve pending rule changes first. Uncertain decisions and changes outside the rules remain suggestions.

The full-screen report separates proposed edits from findings that need follow-up. Select a finding to see its evidence and recommendation. A follow-up explains why there is no rule edit to approve. Final review lists both the selected edits and everything left unchanged.

New projects and new import drafts limit milestone introductions to onboarding and planning by default. On older projects, when a finding concerns Tenet’s original startup instructions, **Include handoff fix** adds a project-specific change to your selection. Review the exact changes to HANDOFF.md and any selected rule edits together. Save only if you want the new behavior for future handoffs. Other projects keep their settings.

For a finding that needs a decision, read the question under **Your input needed**. Choose **Answer in chat**, type your answer or select a suggested reply, then press **Send**. Each finding has its own conversation, separate from project chat. The assistant can propose a supported single-line edit for review or walk you through a change in the relevant editor. Saving a file makes the previous report read-only. Choose **Back to finding** to return, or **Leave for later** to keep the item open without changing files. Running another audit checks the evidence again.

Choose **Keep current wording** to resolve a finding without editing a project file. Tenet records the decision in this browser for the current audit and removes only that finding from the selection. Follow the prompt to the next open finding or review the remaining edits. **Reopen finding** lets you reconsider. **Leave for later** keeps the decision open. If a file has unreviewed changes on disk, approving the entire file is a separate action.

Reports, selections and the open finding are stored per project in this browser. Reopen Audit rules to continue. New audit keeps earlier reports available in the date and focus menu. The summary lists included and excluded documents and offers Delete saved report. Older project revisions are read-only. Clearing browser data removes this history.

## Where things live

Imported projects use the selected live folder by default. New starter projects and optional documents-only copies get a folder under `~/TenetProjects`. Set TENET_HOME before launch to choose another parent, or TENET_PORT to change the port. Existing AgentSwarm workspaces with a .state directory continue to open in place. SWARM_HOME, SWARM_PORT and the original archive and browser storage keys remain supported. Back up the entire parent including hidden state. For this prototype keep project folder names stable and use one server per parent.

| Location | Responsibility |
| --- | --- |
| .state per-project JSON | Approved model, approved file snapshots, observed text, and history outside the working project |
| AGENTS.md in a generated project | Short entry point linking the required context |
| docs/RULES.md | Scoped directives with reasons. Each entry uses `- [Scope] Rule — Reason` |
| docs/TEAM.md | Derived reporting lines, roles, prompts and preferred tools |
| docs/PRD.md and docs/PROCESS.md | Project goal and work sequence |
| HANDOFF.md | First prompt for the root agent |
| src, assets and docs/notes | Starter folders for implementation, assets and notes |

## What oversight means here

- Scans the selected project when opened, every five seconds while visible without a dialog, and before an update. Reads UTF-8 Markdown up to 1 MB per file. Skips .git, node_modules, .venv, dist and build. Designed for small projects.
- External edits are already visible to agents on disk until reviewed. Review shows observed differences against the approved snapshot. It can miss intermediate saves. Observation time and file content cannot establish the author, intent or exact edit time.
- Restore replaces a file with approved text. Generated routing and team files are edited via their sources. New Markdown files can be tracked. History contains local diffs, including rejected text. Treat it as sensitive, editable local data. Avoid concurrent writes during a save. There is no multi-file transaction or enforcement layer.
- The rule audit searches for broad language, repetition and possible directives elsewhere. It can miss paraphrases and flag harmless text. No access to T3 transcripts, no live agent execution, no MCP requirement.
- Optional Codex actions use the installed signed-in CLI in ephemeral read-only mode. Draft sends form data. See [Ask AI and rule audits](#ask-ai-and-rule-audits) for chat and audit context. These actions use the configured provider and may consume account usage. Keep private material out of those requests. No AI request runs during ordinary local edits.

## Verification

Run `python -m unittest -v`. Tests use temporary folders. Browser checks covered the Atlas graph, switching views, role editing, project creation, document updates and outside-change review. A synthetic prompt verified connectivity with Codex CLI 0.177.4. The next question is whether the written handoff improves actual delegation in a fresh project.

## Process creator

The process selector lists the default workflow and any specialists. Viewing a chart does not activate it for every request. Each named workflow has an intent, trigger, skip condition and handoff in the same docs/PROCESS.md. The first is the fallback. Tell agents which specialist to use through those fields. Tenet does not execute work or automatically enforce routing.

Use New process or Rebuild. Set priorities with the presets, sliders or your own wording. The interview receives the six approved documents, intent, recent answers and any draft chart. Continue the interview for one question at a time or generate when ready. Review assumptions in Creator notes, adjust the chart or ask for revisions. Review changes shows the exact file diff. Only Save process publishes it.

AI interviews and their charts are saved in this browser per project. Resume from Process after refreshing. If the approved revision changed, copy useful answers and start a fresh interview. Manual edits also use a browser draft. Resume it from Review before starting another workflow. The process selector can save a named template locally for other projects. Reusing the same name replaces that template. Review owner names and project-specific wording when copying.

## Process map and audit

Process opens the approved workflow as an editable chart. Add a step with +, add a branch, or connect to another step. Conditions belong on outgoing paths. Dragging a card changes browser layout only. Branch edits are drafts until Review changes → Save process. Check that the draft is saved in this browser before leaving.

A local check flags unreachable steps, paths with no finish, missing branch labels, unmatched owners, absolute requirements, and possible references to obsolete instructions. Audit sends the current draft or approved process, the other five managed files, optional selected references and your feedback to Codex. The report and proposed chart are suggestions. Preview replaces the unsaved draft. Saving updates the managed process only. Review reported conflicts in other documents separately. Freeform Markdown stays together as one node if the parser cannot map it losslessly. Run an audit to propose a more useful structure.

## Importing an existing project

The native picker uses Python Tk on the desktop running Tenet. Some browsers hide the full path when you drop a folder. Tenet can compare up to 100 top-level names with folders in common locations and recent project directories. A match is a suggestion. Verify the path before scanning or use the picker for other locations. The last ten successful scan paths stay in this browser.

1. Open the project selector and choose Import existing project. Click Choose a folder, drop a single folder or paste an absolute path outside Tenet storage. Check the displayed path before scanning. Use a trusted local project and avoid changing it during import.
2. The local inventory examines UTF-8 Markdown (.md, .markdown, .mdx) up to 1 MB per file. Review flags are heuristics, including false positives in historical files. Open a filename to inspect its source. Confirm which originals to rewrite, keep as references, or archive only. The six reserved managed paths must be rewritten.
3. Check the AI selection before using Codex. Only selected document text, reference paths and owner feedback are included in the onboarding prompt. Large selections can use several requests and verified excerpts. Manual setup starts from one role and an editable template.
4. **Live project folder** is the default. Inventory estimates the original Markdown backup size. After reviewing the process, team, rules and generated documents, choose **Compare with disk**. Approving backs up the scanned Markdown in Tenet storage and writes the listed edits to the project. Other files stay in place.
5. To leave the original project untouched choose **Separate documents-only copy** during Inventory. Tenet saves original Markdown in `.agentswarm-archive/originals`, writes managed documents and retains references at their relative paths. It never copies source code, binaries, configuration or other non-Markdown files. Generated documents, metadata and future versions consume additional space.

## Full-screen onboarding guide

Inventory lists files from the original folder. The remaining steps open on **Optimized** after an AI audit, or **Draft** for manual setup. This is the proposed document set with your edits. A retained reference can be unchanged.

Choose **Original** to inspect the source without editing. Select a step, role or rule to highlight its passage. A map labelled **AI reconstruction** interprets the selected documents. Check the highlighted quotes and verify connections against the original text. The original file menu also includes archived documents. If there is no matching file, the reader identifies the source it opened instead.

Older drafts can use **Map original with AI** when a structured map is unavailable. This sends the files selected for analysis to Codex and leaves your edits alone. Return to the draft to edit or create the copy. A changed source folder requires a new scan.


Select a process or team node, rule, document or audit finding. The middle panel edits the draft. Highlight a passage and choose **Ask about selection**, or use **Explain & trace**. **Remove everywhere** prepares a question you can refine before sending. Ask for a recommendation, review the proposed file diffs, then revise, discard or apply them together. **Undo AI edits** restores the last application until you edit the draft again. Manual removal affects only the selected item and its links.

After a recommendation, choose Prepare recommended changes to request a proposal. Look for the pending reply in chat. Apply to draft shows affected files and highlights added and updated nodes. Removed items appear in the summary. Renames can appear as a removal and an addition.

The guide receives the selected Markdown sources, current draft and generated text, initial audit, owner context, current question, last 12 exchanges and any pending diff. The combined input limit is 270,000 serialized characters. The browser saves the draft and conversation locally. A running question can be resumed after refresh. After a reply, a local literal search checks suggested terms in generated files and all retained references. It can miss synonyms. Include additional matching references explicitly and ask again. Archived history and code stay outside the search.

Review shows the six generated files and any revised retained references. Only final approval writes the reviewed documents. Original Markdown remains in the archive. Rebuilding from Inventory replaces the draft after confirmation.

## Version history

History lists recorded changes. Expand a revision and choose Compare version when a snapshot is available. Compare a version and restore it as a new revision. Resolve external changes first. Snapshots live in .versions beside .state. Restore covers the six managed documents and team, rule and process settings. New snapshots also include retained references. Older snapshots may omit references. Code, the archive, folder connections and browser layout are excluded. This is not a Git backup.

## Connect an imported project to its live folder

**Copy only · Link live** means your agent in the original checkout cannot see saves yet. Open that sidebar item and choose **Connect live folder**. For older imports enter the full path on the machine running Tenet. Compare it with the actual checkout used by the agent, including any worktree.

Review every proposed replacement, especially if the agent already edited live files. Tenet keeps newer live references when the copy still matches the imported original. Other differences show the approved copy replacing the live text. Cancel if a change would lose work. Resolve outside edits before connecting. Files outside the tracked set shown in the comparison stay in place and may still contain instructions.

Approve the switch once. Tenet backs up replaced originals under `.live-backups` in its storage directory. **Live folder** shows the destination and backup location. Future approved saves, restores and scans use that path directly. The copy stays on disk and stops receiving saves. A missing live folder stops access until the path is restored. Keep the checkout available and back up both the checkout and Tenet storage. After linking, use **Team → Align docs** and have the agent reread the approved files there.

## Reset from disk or remove a project

When the live folder and Tenet disagree, open the project selector and choose **Reset from disk** under the current project. There is no need to approve the stale copy or resolve pending edits first.

1. Check the path against your agent’s checkout. A linked project uses its live folder. An unlinked import suggests its original source when known. For older imports enter the absolute path yourself.
2. Scan and review the Markdown inventory. Select which references to send for AI analysis. Large selections can use multiple AI requests. The final audit may use verified excerpts and miss details. Compare proposals against **Original**.
3. Choose **Audit and draft with Codex** to re-optimize. Manual setup starts from a solo template. Review the process, team, rules and documents. If source documents change during review, return to Inventory and choose **Rescan current folder** to replace the draft.
4. Choose **Compare with disk**. Review the path and every proposed replacement. Until you confirm, the current project stays registered and the source remains untouched.
5. **Back up and apply changes** saves the scanned Markdown under `.live-backups`, archives the previous Tenet record under `.retired` and begins a new project history managing the selected folder directly. Previous drafts, inactive stacks and audit selections stay with the old identity. Files outside the changes stay in place, including documents classified as Archive. Code and Git history stay untouched.

**Remove from Tenet** stops managing the folder and places the registration in `.removed`. It keeps the files, working copies, backups, earlier versions and local browser data. This is not a data purge. Choose **Removed projects** and select a folder to run fresh onboarding. Removing the last project leaves an empty project list.

## Project storage and legacy cleanup

For a failed import with no project record, **Projects → Storage → Delete failed import…** previews the exact local folder, file count and size. Check that your working project is elsewhere. Type the folder name to permanently delete the entire copy, including hidden files, unique work and archived originals. This cannot be undone. Tenet checks for changes again and blocks registered copies, recognized live or source folders, Git checkouts, links and mounts. Close programs using the copy first. Locked files can interrupt deletion partway through.

If you’re unsure whether the folder contains unique work, use the comparison below.

Open **Projects → Storage** to see logical file sizes for Tenet project records, versions, backups, local documents and other local files. External project contents are excluded. Older copies left before registration appear as **Unregistered copy** when they have a Tenet archive. Updating the app leaves all existing files intact.

1. Close any programs using the old copy. Choose **Check for duplicates** and verify the original project path. Enter it manually if Tenet has no record of it.
2. **Compare files** reads matching relative paths byte for byte. Review the source, destination, list and size. A large comparison can take time.
3. **Delete verified duplicates** repeats the comparison and permanently removes only confirmed non-Markdown duplicates in the Tenet copy. It leaves the external originals, documents, archives and unmatched files in place. The tool skips links, hidden paths and Git checkouts. If a file has changed since preview, compare again. Empty directories may remain.

An unregistered archive is evidence of a previous import, not proof that the whole folder is disposable. Never delete an entire project folder just to recover space.
