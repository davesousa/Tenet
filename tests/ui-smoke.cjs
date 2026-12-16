// Optional end-to-end check. Run with Node, Playwright, Chromium and Python on PATH.
// Uses a disposable browser profile, synthetic source and a private loopback server.
const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createInterface } = require("node:readline");

async function run() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tenet-smoke-"));
  const home = path.join(tmp, "workspace");
  const source = path.join(tmp, "Storefront");
  fs.mkdirSync(source);
  const original = path.join(source, "README.md");
  fs.writeFileSync(original, "# Storefront\n");
  fs.mkdirSync(path.join(source, "docs"));
  fs.writeFileSync(
    path.join(source, "docs", "PROCESS.md"),
    "# Process\n\n1. Original intake\n2. Original approval\n",
  );
  const server = spawn(
    process.env.PYTHON || "python",
    [
      "-u",
      "-c",
      `
import server
server.CODEX = None
http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
server.PORT = http.server_port
print(server.PORT)
http.serve_forever()
`,
    ],
    {
      cwd: path.resolve(__dirname, ".."),
      env: { ...process.env, TENET_HOME: home, TENET_PORT: "0" },
      stdio: ["ignore", "pipe", "inherit"],
      windowsHide: true,
    },
  );
  let browser;
  try {
    const lines = createInterface({ input: server.stdout });
    const [port] = await Promise.race([
      once(lines, "line"),
      once(server, "exit").then(() => {
        throw Error("Test server stopped");
      }),
    ]);
    assert.match(port, /^\d+$/);
    browser = await chromium.launch({
      channel: process.env.TENET_BROWSER || undefined,
    });
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(6000);
    const action = (name) =>
      page
        .locator('[data-act="' + name + '"]')
        .first()
        .click();
    const submit = () =>
      page.locator("dialog[open] form > .actions > button.primary").click();
    const closed = () => page.locator("dialog").waitFor({ state: "hidden" });
    const title = (text) =>
      page.locator("#dialogTitle").filter({ hasText: text }).waitFor();
    await page.goto("http://127.0.0.1:" + port);
    await action("theme");
    await action("collapse");
    await page.reload();
    await page.waitForSelector("html.compact[data-theme=dark] .node");
    await action("collapse");
    await action("child:1");
    await page.fill("#editor [name=name]", "Accessibility reviewer");
    await page.fill("#roleNotes", "Check tab order and screen reader labels.");
    const snapshot = () => page.evaluate(() => structuredClone(currentTeam()));
    const withWorker = await snapshot();
    await action("dropNode");
    await submit();
    await closed();
    assert.equal((await snapshot()).length, withWorker.length - 1);
    await page.reload();
    await action("editUndo");
    assert.deepEqual(await snapshot(), withWorker);
    await page.keyboard.press("Control+Shift+z");
    assert.equal((await snapshot()).length, withWorker.length - 1);
    await page.keyboard.press("Control+z");
    assert.deepEqual(await snapshot(), withWorker);
    await action("agent:1");
    await action("dropNode");
    await submit();
    await closed();
    await action("editUndo");
    assert.deepEqual(await snapshot(), withWorker);
    await action("teamDiscard");
    await submit();
    await closed();
    assert.ok(await page.isDisabled('[data-act="editUndo"]'));
    await action("agent:1");
    await action("teamExpand");
    await page.fill("#roleNotes", "Review checkout before launch.");
    assert.match(await page.innerText(".teamSave"), /Draft saved in browser/);
    const beforeHelper = await snapshot();
    const worker = beforeHelper.find((a) => a.parent === "1");
    let teamRequest;
    await page.route("**/api", async (route) => {
      const req = route.request().postDataJSON();
      if (req.action !== "startChat") return route.continue();
      teamRequest = req.visibleTeam;
      const teamPlan =
        req.visibleTeam.mode === "build"
          ? {
              updates: {},
              additions: [
                {
                  id: "added",
                  parent: "1",
                  name: "Research lead",
                  prompt: "Interview users",
                  model: "Inherit",
                  thinking: "Inherit",
                  harness: "Inherit",
                  color: 2,
                },
              ],
            }
          : {
              updates: { [worker.id]: "Check checkout flows." },
              additions: [],
            };
      return route.fulfill({
        json: {
          state: "ready",
          result: {
            answer: "Ready for review",
            recommendation: "advice",
            teamPlan,
          },
        },
      });
    });
    await action("teamHelper");
    assert.equal(await page.inputValue("[name=leadId]"), "1");
    await submit();
    await title("Review team draft");
    assert.equal(teamRequest.mode, "align");
    assert.deepEqual(teamRequest.team, beforeHelper);
    await page.selectOption(".workerReview [name=provider]", "Codex CLI");
    await page.fill(
      ".workerReview textarea",
      "Review checkout keyboard navigation.",
    );
    await submit();
    await closed();
    const updated = (await snapshot()).find((a) => a.id === worker.id);
    assert.equal(updated.harness, "Codex CLI");
    assert.equal(updated.prompt, "Review checkout keyboard navigation.");
    await action("editUndo");
    assert.deepEqual(await snapshot(), beforeHelper);
    await action("agent:1");
    await action("teamHelper");
    await page.selectOption("[name=mode]", "build");
    await page.fill("[name=goal]", "Research checkout");
    await submit();
    await title("Review team draft");
    await submit();
    await closed();
    assert.equal((await snapshot()).at(-1).name, "Research lead");
    await action("editUndo");
    await action("agent:1");
    await action("ask");
    await page.fill(".conversation textarea", "Align my workers");
    await action("sendAI");
    await action("reviewTeamPlan");
    assert.equal(teamRequest.selectedId, "1");
    assert.deepEqual(teamRequest.team, beforeHelper);
    await submit();
    await closed();
    assert.equal(
      (await snapshot()).find((a) => a.id === worker.id).prompt,
      "Check checkout flows.",
    );
    await action("editUndo");
    await page.unroute("**/api");
    await action("agent:1");
    await page.keyboard.press("Escape");
    await action("page:Changes");
    await action("resumeTeam:main");
    await page.reload();
    await action("teamReview");
    await title("Review team changes");
    assert.match(
      await page.innerText("dialog"),
      /Review checkout before launch/,
    );
    await submit();
    await closed();

    await action("page:Process");
    const chart = () => page.evaluate(() => structuredClone(steps()));
    const originalChart = await chart();
    await action("flowSelect:1");
    await action("flowRemove");
    await submit();
    await closed();
    const shortened = await chart();
    assert.equal(shortened.length, originalChart.length - 1);
    await action("editUndo");
    assert.deepEqual(await chart(), originalChart);
    await action("editRedo");
    assert.deepEqual(await chart(), shortened);
    await page.keyboard.press("Control+z");
    assert.deepEqual(await chart(), originalChart);
    await page.locator(".stepCard").first().click();
    await action("flowExpand");
    await page.fill(".flowSide [name=detail]", "Confirm project intent.");
    await action("page:Changes");
    await action("resumeProcess");
    await action("editUndo");
    assert.deepEqual(await chart(), originalChart);
    await action("editRedo");
    await action("flowSave");
    await title("Review process changes");
    assert.match(await page.innerText("dialog"), /Confirm project intent/);
    await submit();
    await closed();

    await action("page:Changes");
    await action("restore:0");
    await submit();
    await closed();
    await action("page:Rules");
    const before = await page.locator(".ruleLine").count();
    await action("rule:new");
    await page.fill("[name=text]", "Review the checkout once");
    await page.fill("[name=why]", "Requested by owner");
    await submit();
    await action("returnForm");
    await submit();
    await title("Review file changes");
    await submit();
    await closed();
    assert.equal(await page.locator(".ruleLine").count(), before + 1);
    await action("ask");
    await page.fill(".conversation textarea", "Separate project question");
    await page.keyboard.press("Escape");
    await action("audit");
    await title("Audit rules");
    // Keep the decision and its replies together across navigation and reloads.
    const decision = "Should QA own release tests or all tests?";
    const auditAction = (key) =>
      page.locator('[data-audit="' + key + '"]').click();
    const originalRule = await page.evaluate(() => s.p.rules[0]);
    const originalText = await page.evaluate(() => s.docs["docs/RULES.md"]);
    let received;
    await page.route("**/api", async (route) => {
      const req = route.request().postDataJSON();
      if (req.action === "auditRules")
        return route.fulfill({
          json: {
            state: "ready",
            result: {
              rev: req.rev,
              summary: "One question",
              findings: [
                {
                  title: "Release owner",
                  kind: "Scope",
                  source: "docs/PROCESS.md",
                  problem: "No test owner",
                  fix: "Assign release tests to QA.",
                  action: "discuss",
                  question: decision,
                },
                {
                  title: "Narrow release rule",
                  kind: "Scope",
                  source: "docs/RULES.md",
                  fix: "Limit the review.",
                  action: "edit",
                  rule: 1,
                  before: originalRule,
                  replacement: {
                    ...originalRule,
                    text: "Review releases once.",
                  },
                },
              ],
            },
          },
        });
      if (req.action === "startChat") {
        received = req;
        return route.fulfill({
          json: {
            state: "ready",
            result: {
              rev: req.rev,
              answer: "Open Process and select the release step.",
              question: "Who handles a failed check?",
              recommendation: req.history.length ? "keep" : "advice",
              file: "docs/RULES.md",
              line: 3,
            },
          },
        });
      }
      return route.continue();
    });
    await submit();
    await page.getByText(decision, { exact: true }).waitFor();
    await auditAction("discuss");
    await title("Resolve finding");
    await page.fill(".conversation textarea", "Release only");
    await action("sendAI");
    await page
      .getByText("Who handles a failed check?", { exact: true })
      .waitFor();
    assert.equal(received.finding.question, decision);
    assert.equal(received.question, "Release only");
    await page.click("#backToAudit");
    await auditAction("later");
    await auditAction("toggle");
    await page.reload();
    await action("page:Rules");
    await action("audit");
    await auditAction("0");
    await auditAction("discuss");
    await page
      .getByText("Who handles a failed check?", { exact: true })
      .waitFor();
    await page.fill(".conversation textarea", "Keep the existing wording");
    await action("sendAI");
    await action("reviewChat");
    await title("Review AI proposal");
    await submit();
    await page
      .locator(".auditNotice.success")
      .getByText("Resolved · Kept current wording")
      .waitFor();
    assert.match(
      await page.innerText(".auditCounts"),
      /0 need follow-up.*1 resolved/,
    );
    assert.equal(await page.locator("[data-audit=later]").count(), 0);
    await page.reload();
    await action("page:Changes");
    await action("audit");
    await page.locator(".auditNotice.success").waitFor();
    await page.locator(".auditFoot [data-audit=review]").click();
    await page.locator(".auditDiff").waitFor();
    assert.equal(
      await page.locator("dialog").evaluate((el) => el.clientWidth),
      1440,
    );
    assert.ok(
      (await page
        .locator(".auditCompare .auditRule")
        .first()
        .evaluate((el) => el.clientWidth)) > 300,
    );
    assert.match(
      await page.innerText(".auditDetail"),
      /Resolved · Kept current wording/,
    );
    assert.equal(
      await page.evaluate(() => s.docs["docs/RULES.md"]),
      originalText,
    );
    await auditAction("back");
    await auditAction("reopen");
    await auditAction("keep");
    await page.unroute("**/api");
    await auditAction("close");
    await action("ask");
    assert.equal(
      await page.inputValue(".conversation textarea"),
      "Separate project question",
    );
    await page.keyboard.press("Escape");
    await action("page:Documents");
    await action("doc:0");
    await action("askDoc:0");
    await title("Ask AI");
    await page.fill(".conversation textarea", "Explain these instructions");
    await page.keyboard.press("Escape");
    await action("ask");
    assert.equal(
      await page.inputValue(".conversation textarea"),
      "Explain these instructions",
    );
    const longRule = "Check each assigned task and integrate the results. "
      .repeat(7)
      .trim();
    const line = "- [Coordination] " + longRule + " — Project scope.";
    await page.route("**/api", (route) =>
      route.request().postDataJSON().action === "startChat"
        ? route.fulfill({
            json: {
              state: "ready",
              result: {
                recommendation: "edit",
                file: "docs/RULES.md",
                line: 3,
                replacement: line,
                answer: "Review the rule.",
                rev: received.rev,
              },
            },
          })
        : route.continue(),
    );
    await action("sendAI");
    await action("reviewChat");
    await page.fill("#replacement textarea", "Missing scope");
    assert.ok(await page.isDisabled("dialog .actions button.primary"));
    assert.match(await page.innerText("#effect"), /Scope/);
    await page.fill("#replacement textarea", line);
    assert.match(await page.innerText("#effect"), /only docs\/RULES.md/);
    await submit();
    await closed();
    assert.equal(await page.evaluate(() => s.p.rules[0].text), longRule);
    await page.unroute("**/api");
    await action("page:Activity");
    await page.locator(".record summary").first().click();
    await page.locator(".record[open] button").click();
    await title("Compare version");
    await page.keyboard.press("Escape");
    await action("handoff");
    await page.waitForSelector("#copytext");
    await page.keyboard.press("Escape");

    await action("projects");
    await action("new");
    await page.fill("dialog [name=name]", "Fresh project");
    await page.fill("dialog [name=goal]", "Practice reviews");
    await page.fill("dialog [name=audience]", "Designers");
    await page.keyboard.press("Escape");
    await action("projects");
    await action("new");
    assert.equal(await page.inputValue("dialog [name=name]"), "Fresh project");
    await submit();
    await closed();
    await page.setViewportSize({ width: 390, height: 844 });
    await action("menu");
    await action("projects");
    await action("import");
    await page.fill("dialog [name=path]", source);
    await submit();
    await page.waitForSelector("[name=destination]");
    assert.equal(await page.inputValue("[name=destination]"), "live");
    await page.selectOption("[name=destination]", "copy");
    await action("manual");
    const toggle = (v) => page.locator('[data-version="' + v + '"]').click();
    await page.waitForSelector("[data-version=draft][aria-pressed=true]");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.fill(".gEditor [name=title]", "Edited proposed step");
    await page.keyboard.press("Control+z");
    assert.notEqual(
      await page.inputValue(".gEditor [name=title]"),
      "Edited proposed step",
    );
    await page.click("[data-guide=manualRedo]");
    await page.fill("#question", "Preserve this question");
    await toggle("original");
    await page.locator(".originalView .gNode").nth(1).click();
    await page
      .locator(".sourceReader mark")
      .filter({ hasText: "Original approval" })
      .waitFor();
    assert.equal(await page.locator(".guideGrid").isVisible(), false);
    await toggle("draft");
    assert.equal(
      await page.inputValue(".gEditor [name=title]"),
      "Edited proposed step",
    );
    assert.equal(await page.inputValue("#question"), "Preserve this question");
    await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem("agentswarm-import-v1"));
      delete saved.original;
      delete saved.manual;
      saved.summary = "Existing AI audit";
      localStorage.setItem("agentswarm-import-v1", JSON.stringify(saved));
    });
    await page.reload();
    await page
      .getByRole("button", { name: "Optimized", exact: true })
      .waitFor();
    await toggle("original");
    await page.locator(".sourceReader mark").waitFor();
    await toggle("draft");
    assert.equal(
      await page.inputValue(".gEditor [name=title]"),
      "Edited proposed step",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    for (const next of ["Team", "Rules", "Documents", "Review"]) {
      await page.getByRole("button", { name: "Continue to " + next }).click();
      await page.waitForSelector("[data-version=draft][aria-pressed=true]");
      await toggle("original");
      await page
        .locator(".sourceReader pre")
        .filter({ hasText: /Storefront|Original intake/ })
        .waitFor();
      assert.equal(
        await page.locator(".actions > .primary").last().isVisible(),
        false,
      );
      await toggle("draft");
    }
    await page
      .getByRole("button", { name: "Create documents-only copy" })
      .click();
    await closed();
    assert.equal(fs.readFileSync(original, "utf8"), "# Storefront\n");
    await page.waitForSelector(".flowStage");
    await page.setViewportSize({ width: 1440, height: 900 });
    await action("folder");
    await action("linkLive");
    await title("Connect a live folder");
    assert.equal(await page.inputValue("dialog [name=path]"), source);
    await submit();
    await title("Review live folder");
    assert(!fs.existsSync(path.join(source, "AGENTS.md")));
    await submit();
    await closed();
    await page.reload();
    await page
      .getByRole("button", { name: "Live folder", exact: true })
      .waitFor();
    assert(fs.existsSync(path.join(source, "AGENTS.md")));
    await action("page:Team");
    const brief = path.join(source, "docs", "PRD.md");
    fs.appendFileSync(brief, "\nKeep this outside edit.\n");
    fs.writeFileSync(path.join(source, "note.md"), "Unrelated note");
    await action("stackActivate:main");
    await title("Review before alignment");
    assert.match(await page.innerText("dialog"), /Keep this outside edit/);
    await action("alignmentAccept");
    await title("Use the file on disk?");
    await submit();
    await title("Align project documents");
    assert.match(
      await page.innerText("dialog"),
      /1 outside change stays pending/,
    );
    if (await page.locator('[data-act="localStack"]').count())
      await action("localStack");
    else await submit();
    await title("Review Project team");
    assert.match(await page.innerText("dialog"), /Live project/);
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      s.codex = true;
    });
    await page.route("**/api", async (route) => {
      const body = route.request().postDataJSON();
      if (body.action !== "alignTeam") return route.continue();
      fs.appendFileSync(path.join(source, "note.md"), " changed during review");
      return route.fulfill({
        json: {
          state: "ready",
          result: {
            edits: [
              {
                field: "workflow/1/step/1/title",
                before: "Edited proposed step",
                after: "Aligned intake",
              },
            ],
            unresolved: [],
          },
        },
      });
    });
    await action("stackActivate:main");
    await submit();
    await title("Review Project team");
    await submit();
    await closed();
    assert.match(
      fs.readFileSync(path.join(source, "docs", "PROCESS.md"), "utf8"),
      /Aligned intake/,
    );
    assert.match(fs.readFileSync(brief, "utf8"), /Keep this outside edit/);
    assert.deepEqual(await page.evaluate(() => Object.keys(s.pending)), [
      "note.md",
    ]);
    const oldProject = await page.evaluate(() => s.id);
    await action("projects");
    await action("restartProject");
    assert.equal(await page.inputValue("dialog [name=path]"), source);
    await submit();
    await page.locator(".docChoice").filter({ hasText: "note.md" }).waitFor();
    await action("manual");
    for (const name of ["Team", "Rules", "Documents", "Review"]) {
      await page.getByRole("button", { name: "Continue to " + name }).click();
    }
    await page.getByRole("button", { name: "Compare with disk" }).click();
    await title("Confirm onboarding from disk");
    assert.equal(await page.evaluate(() => s.id), oldProject);
    await submit();
    await closed();
    const resetId = await page.evaluate(() => s.id);
    assert.notEqual(resetId, oldProject);
    assert.equal(await page.evaluate(() => s.live), source);
    const liveText = fs.readFileSync(brief, "utf8");
    await action("projects");
    await action("removeProject");
    await submit();
    await closed();
    assert.equal(fs.readFileSync(brief, "utf8"), liveText);
    await action("projects");
    await action("removed");
    await action("readd:" + resetId);
    assert.equal(await page.inputValue("dialog [name=path]"), source);
    await page.keyboard.press("Escape");
    for (
      let remaining = 5;
      remaining > 0 && !(await page.evaluate(() => s.empty));
      remaining--
    ) {
      await action("projects");
      await action("removeProject");
      await submit();
      await closed();
    }
    await page.reload();
    await page.getByText("No active projects").waitFor();
    await action("removed");
    await action("readd:" + resetId);
    await submit();
    await action("manual");
    for (const name of ["Team", "Rules", "Documents", "Review"]) {
      await page.getByRole("button", { name: "Continue to " + name }).click();
    }
    await page.getByRole("button", { name: "Compare with disk" }).click();
    await title("Confirm onboarding from disk");
    await submit();
    await closed();
    assert.equal(await page.evaluate(() => s.live), source);
    await action("projects");
    const partial = path.join(home, "Interrupted");
    fs.mkdirSync(path.join(partial, ".agentswarm-archive", "originals"), {
      recursive: true,
    });
    for (const dir of [partial, source])
      fs.writeFileSync(path.join(dir, "game.bin"), "test duplicate");
    await action("storage");
    await page.getByText(/in project storage/).waitFor();
    await page.getByRole("button", { name: "Check for duplicates" }).click();
    await page.fill("dialog [name=source]", source);
    await submit();
    await title("Review duplicate files");
    assert(fs.existsSync(path.join(partial, "game.bin")));
    await submit();
    await title("Cleanup finished");
    assert(!fs.existsSync(path.join(partial, "game.bin")));
    assert.equal(
      fs.readFileSync(path.join(source, "game.bin"), "utf8"),
      "test duplicate",
    );
    fs.writeFileSync(path.join(partial, "unique.md"), "Partial");
    await action("storage");
    await page.locator("[data-discard]").click();
    await title("Delete failed import?");
    await page.fill("dialog [name=confirm]", "Wrong");
    await submit();
    await page.getByText("Enter the exact folder name.").waitFor();
    assert(fs.existsSync(partial));
    await page.fill("dialog [name=confirm]", "Interrupted");
    await submit();
    await title("Failed import deleted");
    assert(!fs.existsSync(partial));
    assert(fs.existsSync(original));
    await page.keyboard.press("Escape");
    const liveSource = path.join(tmp, "LiveApp");
    fs.mkdirSync(liveSource);
    fs.writeFileSync(path.join(liveSource, "README.md"), "Docs only");
    fs.writeFileSync(path.join(liveSource, "binary.bin"), "untouched");
    await action("projects");
    await action("import");
    await page.fill("dialog [name=path]", liveSource);
    await submit();
    await action("manual");
    for (const name of ["Team", "Rules", "Documents", "Review"]) {
      await page.getByRole("button", { name: "Continue to " + name }).click();
    }
    await page.getByRole("button", { name: "Compare with disk" }).click();
    await title("Confirm onboarding from disk");
    assert(!fs.existsSync(path.join(liveSource, "AGENTS.md")));
    await submit();
    await closed();
    assert.equal(await page.evaluate(() => s.live), liveSource);
    assert(!fs.existsSync(path.join(home, "LiveApp")));
    assert.equal(
      fs.readFileSync(path.join(liveSource, "binary.bin"), "utf8"),
      "untouched",
    );
    assert.deepEqual(errors, []);
    console.log("Tenet UI smoke passed");
  } finally {
    await browser?.close();
    if (server.exitCode === null && server.signalCode === null) {
      const stopped = once(server, "exit");
      server.kill();
      await stopped;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
