<p align="center">
  <img src="docs/images/tenet.svg" width="100%" alt="Tenet — A local workspace for AI coding teams">
</p>

<p align="center">
  <strong>Design your team. Trace the rules. Hand agents a project they can understand.</strong>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> &nbsp; · &nbsp;
  <a href="#catch-rule-creep">Try the demo</a> &nbsp; · &nbsp;
  <a href="docs/guide.md">User guide</a> &nbsp; · &nbsp;
  <a href="docs/vps.md">VPS install and updates</a> &nbsp; · &nbsp;
  <a href="LICENSE">MIT license</a>
</p>

You asked for a design review on **one checkout page**. Three weeks later, your coding agent wants sign-off on **every CSS fix**. Where did that rule come from?

Tenet gives you a place to inspect the instructions your agents read, see what changed, and narrow a rule before it derails another task. It runs locally and writes ordinary Markdown you can review in Git.

![Atlas team map showing an orchestrator with design, engineering and strategy leads and their workers](docs/images/team.png)

## Quick start

You need **Python 3.12** and a browser. The app uses the Python standard library and includes its frontend assets.

```sh
git clone https://github.com/davesousa/Tenet.git
cd Tenet
python server.py
```

Open [127.0.0.1:4317](http://127.0.0.1:4317/). On systems where Python is installed as `python3`, run `python3 server.py`. Press Ctrl+C to stop.

The **Atlas** sample opens on first launch. Explore the maps, edit instructions and review changes without an AI account. AI features use a signed-in Codex CLI with access to GPT-6.3 Astra.

### Updating a Linux VPS

Follow the [one-time setup and agent instructions](docs/vps.md) for a managed systemd installation. Then run this on the VPS whenever you want the latest build from GitHub.

```sh
python3 ~/.local/share/tenet/current/tenet.py update
```

Tenet tests the new build before switching, checks for active work and verifies startup. Project files stay in their own workspace.

## Catch rule creep

Open **Atlas → Review**. A sample edit has turned one checkout review into a project-wide requirement.

```diff
- Always request design approval for every change.
+ Request one design review before shipping the new checkout page.
```

Choose **Edit before accepting** to narrow the rule yourself. Or **Ask AI** to explain the change, propose a correction and refine it with you. Review the diff before accepting it.

![Tenet flagging a possible scope expansion in the sample rules file](docs/images/changes.png)

## Match the team to the task

Select a role to edit it on the canvas. Collapse the sidebar for more room. Switch between light and dark with the sun or moon in the toolbar. **Review** keeps drafts separate from edits already on disk. Open a draft to preview the affected files before saving.

| Team stack | Use it for |
| --- | --- |
| **Solo** | One agent owns the whole task. |
| **Token efficiency** | Lower-cost builders split implementation while a separate reviewer checks the result. |
| **All out** | Leads coordinate specialists across design, engineering and strategy. |

Add a role directly on the map, choose a model or inherit the parent chat's settings, and save the team for another project. Multi-agent slots let a lead choose how many workers to request. Set a cap to include queueing instructions.

Choose **Activate → Prepare aligned changes** to review team assignments and related wording across tracked documents before saving together. Use **Align docs** to check a team that is already active. Your coding harness runs the agents and controls the actual model and concurrency.

## Ask about the whole project

Open **Ask AI** and ask “Why does a copy change trigger a rebuild?” Tenet looks through project instructions, recent activity and pending edits. Attach a document to focus the conversation. For a broader review, **Rules → Audit rules** checks for conflicts, duplicated work and scope creep. Give it a focus or leave the prompt blank, then choose which suggestions to review.

## Build a process with AI

Choose **Process → New process** to start an interview, use a template, duplicate a workflow or start with a blank step. Choose priorities such as build speed or design quality. Generate a chart, adjust it by hand or continue the interview, then review the Markdown changes before saving. Give design, engineering and QA separate workflows with explicit entry conditions, exceptions and handoffs.

## See where work gets stuck

Map owners, decisions, failure paths and handoffs. Check for disconnected steps and loops with no exit. An optional AI audit can compare the process with the brief, rules and team before you publish a change.

![Atlas process map and step editor showing the owner, instructions and next step](docs/images/process.png)

## Bring an existing project

1. **Choose a folder** with the system picker or drag it onto the import window. Confirm the path and scan the Markdown. Decide which files are current, which are references and which belong in the archive.
2. **Question a decision.** Select a node or highlight a sentence. Ask what it means, where it came from and which other instructions rely on it.
3. **Review related edits** across the process, roles, rules, brief and selected references. Revise the proposal or undo it.
4. **Compare with disk.** Live mode is the default. Review the exact document changes before Tenet backs up the Markdown and writes to the selected folder. Choose **Separate documents-only copy** in Inventory to leave the original folder untouched.
5. **Check storage.** [Projects → Storage](docs/guide.md#project-storage-and-legacy-cleanup) shows project usage and lets you compare older imports with their original folders before removing verified duplicates.

If your live files and Tenet disagree, use **Projects → Reset from disk** to [restart onboarding from current documents](docs/guide.md#reset-from-disk-or-remove-a-project). **Remove from Tenet** releases a folder and keeps its files.

In **Inventory**, choose **Solo** for one AI agent. Automatic detection defaults to solo unless the selected rewrite documents support an active team. Human decision makers and occasional helpers belong in the instructions. To revise an existing multi-agent draft, open **Team → Draft solo setup with AI**, review the related changes and apply them to the draft.

<details>
<summary><strong>What will my agents actually read?</strong></summary>

```text
my-project/
├── AGENTS.md          Entry point and reading order
├── HANDOFF.md         Opening prompt for the orchestrator
└── docs/
    ├── PRD.md         Product goals and scope
    ├── TEAM.md        Role prompts, reporting lines and models
    ├── PROCESS.md     Steps, owners and branches
    └── RULES.md       Scoped rules and their rationale
```

The documents remain usable when Tenet is closed. [Explore the workflow and storage model](docs/guide.md).

</details>

## Local data and limits

- Fresh installs store projects under `~/TenetProjects`. Set `TENET_HOME` to change the location. Back up the entire directory, including hidden files.
- Ordinary edits stay local. AI actions send relevant text to Codex and may consume account usage. Check the selected sources before asking. [See what each action sends](docs/guide.md#what-oversight-means-here).
- Tenet compares files with approved snapshots. It can miss intermediate saves and cannot establish who made an edit. An external change is visible on disk until you resolve it.
- This is a single-user preview for trusted local projects. Imported copies can include private configuration. Check the contents before sharing them.

## Contributing

Run `python -m unittest -v` from the repository root. For an optional browser test, run `node tests/ui-smoke.cjs` with Playwright and Chromium installed. Set `TENET_BROWSER=chrome` to use local Chrome. [Open an issue](https://github.com/davesousa/Tenet/issues) with a minimal example using fictional project data, or send a pull request with a focused change and tests.

[MIT](LICENSE) · Bundled assets retain their own licenses for [Inter](web/inter-license.txt), [Lucide](web/lucide-license.txt) and [markdown-it](web/markdown-license.txt).
