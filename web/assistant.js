const renderer = window.markdownit({ html: false, breaks: true });
// Evidence links may be local paths. Display their labels without navigating.
renderer.disable(["image", "autolink"]);
renderer.renderer.rules.link_open = () => '<span class="citation">';
renderer.renderer.rules.link_close = () => "</span>";
function markdown(text) {
  return '<div class="prose">' + renderer.render(text) + "</div>";
}

const unsavedChats = new Map();
function ask(file, audit) {
  const finding = audit?.finding;
  const key = "tenet-chat-" + s.id;
  const chat =
    audit?.chat ||
    unsavedChats.get(key) ||
    JSON.parse(localStorage.getItem(key) || '{"history":[]}');
  const files = [
    ...new Set([...Object.keys(s.docs), ...Object.keys(s.observed)]),
  ];
  if (!chat.job && file) chat.file = file;
  if (!audit && !chat.job && !chat.question && !file) chat.file = "";
  function persist() {
    if (audit) {
      const ok = audit.persist();
      const note = dialog.querySelector(".chatStorage");
      if (note)
        note.textContent = ok
          ? ""
          : "Storage full. Keep this conversation open.";
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify(chat));
      unsavedChats.delete(key);
    } catch {
      unsavedChats.set(key, chat);
    }
    const note = dialog.querySelector(".chatStorage");
    if (note)
      note.textContent = unsavedChats.has(key)
        ? "Storage full · Keep this tab open to preserve recent edits."
        : "";
  }
  function display(launch = false) {
    const last = chat.history.at(-1);
    const ctx = audit ? null : chat.job ? chat.context : visibleTeam();
    modal(
      audit ? "Resolve finding" : "Ask AI",
      (audit
        ? '<div class="findingBack"><button type="button" id="backToAudit">' +
          icon("arrow-left") +
          "Back to finding</button><small>" +
          (chat.job
            ? "Checking this finding…"
            : "Your replies stay with this finding.") +
          "</small></div>"
        : "") +
        '<div class="conversation"><small>' +
        esc(s.p.name) +
        " · GPT-6.3 Astra High</small>" +
        (ctx
          ? '<div class="teamContext"><small>Includes team instructions · ' +
            esc(teamLabel(ctx)) +
            "</small>" +
            btn("teamHelper", "Team Helper", "users", "flat") +
            "</div>"
          : "") +
        '<div class="chatStorage warn" role="status"></div><div class="messages" role="log" aria-label="Project conversation">' +
        (!audit && !chat.history.length && !chat.job
          ? '<div class="chatStart">' +
            icon("sparkles") +
            '<h3>What would you like to know?</h3><p>Ask about a role, workflow or rule. You’ll review any proposal before it changes a file.</p><div class="choices">' +
            [
              "What’s slowing down this process?",
              "Which rules might be too broad?",
              "Who owns testing?",
            ]
              .map((x) => '<button type="button">' + x + "</button>")
              .join("") +
            "</div></div>"
          : "") +
        (finding
          ? '<section class="auditStep"><small>' +
            esc(finding.source) +
            "</small><h3>" +
            esc(finding.title) +
            "</h3><p>" +
            esc(finding.fix) +
            "</p><strong>" +
            esc(finding.question) +
            "</strong></section>"
          : "") +
        dialogue(chat.history) +
        (finding && last?.followup && !last.review && !chat.job
          ? "<p><strong>" + esc(last.followup) + "</strong></p>"
          : "") +
        (chat.job
          ? '<div class="talk"><p>' +
            esc(chat.question) +
            "</p></div>" +
            workBubble("Checking project context…")
          : "") +
        (chat.error ? '<p class="warn">' + esc(chat.error) + "</p>" : "") +
        "</div>" +
        (last?.teamPlan && !chat.job
          ? last.applied
            ? '<p class="chatOutcome">Applied to the team draft · Review changes on the canvas to save.</p>'
            : teamMatches(last.context)
              ? btn("reviewTeamPlan", "Review team draft", "users", "ask")
              : '<p class="warn">Proposal for ' +
                esc(last.context.name) +
                ". Open the matching stack or request an updated draft.</p>"
          : last?.savedVersion
            ? '<p class="chatOutcome">Saved ' +
              esc(last.review.file) +
              " · Version " +
              last.savedVersion +
              "</p>"
            : last?.review && last.review.rev === s.rev && !chat.job
              ? btn(
                  "reviewChat",
                  "Review proposed change · " + last.review.file,
                  "file-diff",
                  "ask",
                )
              : last?.review && !chat.job
                ? '<p class="warn">The project changed. Ask again for a current proposal.</p>'
                : "") +
        '<div class="chatTools"><label>' +
        icon("paperclip") +
        '<select aria-label="Optional document">' +
        '<option value="">Attach document (optional)</option>' +
        files
          .map(
            (f) =>
              '<option value="' +
              esc(f) +
              '" ' +
              (chat.file === f ? "selected" : "") +
              ">" +
              esc(f) +
              (f in s.pending ? " · on disk, unreviewed" : "") +
              "</option>",
          )
          .join("") +
        "</select></label>" +
        (audit ? "" : btn("clearChat", "Clear chat", "trash-2", "flat")) +
        "</div>" +
        (audit && !chat.job && !last
          ? '<div class="choices"><button type="button">Use the recommendation and prepare a fix for review.</button><button type="button">Explain the trade-offs first.</button></div>'
          : "") +
        '<textarea placeholder="' +
        (audit
          ? "Type your answer or choose a reply above…"
          : "Ask anything about this project…") +
        '" aria-label="Message">' +
        esc(chat.job ? "" : chat.question) +
        '</textarea><div class="gBar"><small>' +
        (chat.job
          ? audit
            ? "Return to this finding to resume."
            : "Reopen Ask AI to resume this reply."
          : "Codex receives relevant project text, changes, recent activity and chat. Shift+Enter adds a line.") +
        "</small>" +
        btn("sendAI", chat.error ? "Retry" : "Send", "arrow-up", "primary") +
        "</div></div>",
    );
    const box = $(".conversation"),
      log = box.querySelector(".messages"),
      input = box.querySelector("textarea"),
      pick = box.querySelector("select");
    if (audit) $("#backToAudit").onclick = audit.back;
    log.scrollTop = log.scrollHeight;
    persist();
    if (chat.job) {
      box
        .querySelectorAll("input,select,textarea,button")
        .forEach((el) => (el.disabled = true));
      return trackJob(
        box,
        {
          job: chat.job,
          finding,
          visibleTeam: chat.context,
          file: chat.file,
          question: chat.question,
          history: chat.history
            .slice(-10)
            .map(({ question, answer, file }) => ({
              question,
              answer,
              file,
            })),
        },
        launch ? "startChat" : "",
        (state) => {
          delete chat.job;
          if (state.state === "ready") {
            const r = state.result;
            chat.history.push({
              question: chat.question,
              file: chat.file,
              answer: r.answer,
              ...(chat.context && hasTeamPlan(r.teamPlan)
                ? { teamPlan: r.teamPlan, context: chat.context }
                : {}),
              followup: r.question,
              review: r.recommendation === "advice" ? null : r,
            });
            chat.question = "";
            chat.error = "";
          } else chat.error = state.message;
          delete chat.context;
          display();
        },
      );
    }
    input.focus();
    const planButton = box.querySelector("[data-act=reviewTeamPlan]");
    if (planButton)
      planButton.onclick = () =>
        reviewHelper(
          last.context,
          last,
          () => display(),
          () => {
            last.applied = true;
            persist();
          },
        );
    input.oninput = () => {
      chat.question = input.value;
      persist();
    };
    pick.onchange = () => {
      chat.file = pick.value;
      persist();
      input.focus();
    };
    box.querySelectorAll(".choices button").forEach(
      (el) =>
        (el.onclick = () => {
          input.value = el.textContent;
          input.oninput();
          input.focus();
        }),
    );
    if (!audit)
      box.querySelector("[data-act=clearChat]").onclick = () => {
        if (confirm("Clear this project’s chat in this browser?")) {
          localStorage.removeItem(key);
          unsavedChats.delete(key);
          ask();
        }
      };
    const reviewButton = box.querySelector("[data-act=reviewChat]");
    if (reviewButton)
      reviewButton.onclick = () => {
        if (last.review.rev !== s.rev) {
          chat.error = "Project changed. Ask again to update this proposal.";
          return display();
        }
        showReview(
          last.review,
          last.reviewRequest ||
            (finding
              ? JSON.stringify(finding) + "\n" + last.question
              : last.question),
          last,
          persist,
          audit,
        );
      };
    function send() {
      if (chat.job || !input.value.trim()) return;
      chat.question = input.value.trim();
      chat.file = pick.value;
      chat.job = crypto.randomUUID();
      if (!audit) chat.context = visibleTeam();
      chat.error = "";
      display(true);
    }
    enterToSend(input, send);
    box.querySelector("[data-act=sendAI]").onclick = send;
  }
  display();
}
function proposalProblem(file, value) {
  if (!value) return "Enter replacement wording or choose Remove.";
  if (/[\r\n\v\f\x1c-\x1e\x85\u2028\u2029]/.test(value))
    return "Remove line breaks from the proposed wording. Text can wrap automatically.";
  if (file !== "docs/RULES.md") return "";
  const parts = /^- \[([^\]]+)\] (.+?) — (.+)$/.exec(value);
  if (!parts || parts.slice(1).some((x) => !x.trim()))
    return "Use the format - [Scope] Rule — Reason. Include the brackets and the long dash before the reason.";
  if ([...parts[1]].length > 249)
    return "Shorten the scope inside brackets to 249 characters or fewer.";
  return "";
}
function showReview(r, request, turn, persist, audit) {
  const { file, recommendation, line } = r;
  const source = s.observed[file] || "",
    lines = source.split("\n"),
    old = lines[line - 1];
  const actionable = recommendation !== "advice";
  const names = { keep: "Keep", edit: "Edit", remove: "Remove" };
  let choice = turn.reviewDraft?.choice || recommendation;
  const pending = file in s.pending;
  modal(
    actionable ? "Review AI proposal" : "AI advice",
    '<div class="chatStorage warn" role="status"></div><small class="citation">' +
      esc(file) +
      (actionable ? " · Line " + line + " · Proposed only" : "") +
      "</small>" +
      (audit ? '<p id="auditEffect"></p>' : "") +
      markdown(r.answer) +
      (actionable
        ? `<div class="reviewBox"><h3>AI recommendation · ${names[recommendation]}</h3><div class="options">${Object.entries(
            names,
          )
            .map(([k, v]) => btn("pick:" + k, v))
            .join(
              "",
            )}</div><div id="before"></div><label id="replacement">Proposed wording<textarea>${esc(turn.reviewDraft?.replacement ?? (r.replacement || old))}</textarea></label><div id="effect"></div></div>`
        : "") +
      "<label>Optional feedback" +
      (r.question ? "<p>" + esc(r.question) + "</p>" : "") +
      '<textarea name="feedback" placeholder="Tell Codex what to change or clarify…">' +
      esc(turn.reviewDraft?.feedback) +
      "</textarea></label>" +
      btn("refine", "Revise with Codex", "sparkles", "ask") +
      btn("backChat", "Back to chat", "arrow-left", "flat") +
      '<p id="progress" role="status"></p>',
    actionable ? "Approve change" : "",
    async () => {
      const revision = proposed();
      if (revision === source && !(file in s.pending)) {
        if (audit) return audit.keep();
        dialog.close();
        return toast("Kept current wording");
      }
      const state = await api("approve", { file, rev: r.rev, revision });
      turn.savedVersion = state.rev;
      delete turn.reviewDraft;
      persist();
      apply(state);
      toast("Saved " + file);
      if (audit) audit.back();
    },
  );
  const form = dialog.querySelector("form"),
    feedback = form.elements.feedback;
  const replacement = form.querySelector("#replacement textarea");
  form.querySelector("[data-act=backChat]").onclick = () => ask("", audit);
  function remember() {
    turn.reviewDraft = {
      choice,
      replacement: replacement?.value,
      feedback: feedback.value,
    };
    persist();
  }
  feedback.oninput = remember;
  persist();
  function proposed() {
    const copy = [...lines];
    if (choice === "edit") copy[line - 1] = replacement.value.trim();
    if (choice === "remove") {
      copy.splice(line - 1, 1);
      if (
        file === "docs/RULES.md" &&
        copy[line - 2] === "" &&
        copy[line - 1] === ""
      )
        copy.splice(line - 2, 1);
    }
    return copy.join("\n");
  }
  function preview() {
    remember();
    form
      .querySelectorAll(".options button")
      .forEach((b) =>
        b.setAttribute("aria-pressed", b.dataset.act === "pick:" + choice),
      );
    $("#before").innerHTML =
      '<small>Current wording</small><div class="' +
      (choice === "keep" ? "" : "red") +
      '">' +
      esc(old) +
      "</div>";
    $("#replacement").hidden = choice !== "edit";
    const revision = proposed();
    const issue =
      choice === "edit" ? proposalProblem(file, replacement.value.trim()) : "";
    $("#effect").innerHTML =
      (issue ? '<p class="warn" role="alert">' + esc(issue) + "</p>" : "") +
      (choice !== "keep" || pending
        ? "<p>Approval updates only <strong>" +
          esc(file) +
          "</strong>. Any changes described for other files require separate review.</p>"
        : "") +
      (choice === "remove" ? "<p>This line will be removed.</p>" : "") +
      (pending
        ? '<p class="warn">External edits are already on disk. Approval accepts every pending change in this file, including lines outside this proposal.</p><details open><summary>Final file · ' +
          esc(file) +
          "</summary><pre>" +
          esc(revision) +
          "</pre></details>"
        : "");
    if (audit) {
      const note = form.querySelector("#auditEffect");
      note.className = choice === "keep" && !pending ? "" : "warn";
      note.textContent =
        choice === "keep" && !pending
          ? "Keep current wording resolves this finding without changing files. Your other selections stay in the audit."
          : "Saving this file creates a new revision. Other selections stay in the old report and need a fresh audit before saving.";
    }
    const approve = form.querySelector("button.primary");
    approve.textContent = pending
      ? "Approve entire file"
      : choice === "keep"
        ? "Keep current wording"
        : choice === "remove"
          ? "Approve removal"
          : "Approve edit";
    approve.disabled =
      !!feedback.value.trim() ||
      (choice === "edit" &&
        (issue !== "" || (!pending && revision === source)));
  }
  if (actionable) {
    form.querySelectorAll(".options button").forEach(
      (b) =>
        (b.onclick = () => {
          choice = b.dataset.act.split(":")[1];
          preview();
        }),
    );
    replacement.oninput = preview;
    feedback.oninput = preview;
    preview();
  }
  const refine = form.querySelector("[data-act=refine]");
  refine.onclick = async () => {
    if (!feedback.value.trim()) {
      feedback.focus();
      $("#progress").textContent =
        "Add feedback first so Codex knows what to revise.";
      return;
    }
    const question =
      request +
      "\nPrior proposal: " +
      JSON.stringify({
        line,
        choice,
        replacement: replacement?.value,
        answer: r.answer,
      }) +
      "\nOwner feedback: " +
      feedback.value;
    const progress = form.querySelector("#progress");
    progress.textContent = "Revising proposal…";
    form
      .querySelectorAll("textarea,button:not([data-act=close])")
      .forEach((el) => (el.disabled = true));
    try {
      const result = await api("ask", { file, question, rev: r.rev });
      if (form.isConnected && dialog.open) {
        turn.review = result;
        turn.reviewRequest = question;
        delete turn.reviewDraft;
        persist();
        showReview(result, question, turn, persist, audit);
      }
    } catch (e) {
      progress.textContent = e.message;
    } finally {
      form
        .querySelectorAll("textarea,button")
        .forEach((el) => (el.disabled = false));
      if (form.isConnected && actionable) preview();
    }
  };
  dialog.scrollTop = 0;
}
