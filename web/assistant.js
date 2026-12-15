const renderer = window.markdownit({ html: false, breaks: true });
// Evidence links may be local paths. Display their labels without navigating.
renderer.disable(["image", "autolink"]);
renderer.renderer.rules.link_open = () => '<span class="citation">';
renderer.renderer.rules.link_close = () => "</span>";
function markdown(text) {
  return '<div class="prose">' + renderer.render(text) + "</div>";
}

function ask(file, prompt) {
  const key = "tenet-chat-" + s.id;
  const chat = JSON.parse(localStorage.getItem(key) || '{"history":[]}');
  const files = [
    ...new Set([...Object.keys(s.docs), ...Object.keys(s.observed)]),
  ];
  if (prompt) {
    if (chat.job)
      return toast(
        "Wait for your current AI reply before discussing a finding.",
      );
    chat.question = [chat.question, prompt].filter(Boolean).join("\n\n");
    chat.file = file || "";
  }
  if (!chat.job && file) chat.file = file;
  if (!chat.job && !chat.question && !file) chat.file = "";
  function persist() {
    localStorage.setItem(key, JSON.stringify(chat));
  }
  function display(launch = false) {
    persist();
    const last = chat.history.at(-1);
    modal(
      "Ask AI",
      '<div class="conversation"><small>' +
        esc(s.p.name) +
        ' · GPT-6.3 Astra High</small><div class="messages">' +
        (!chat.history.length && !chat.job
          ? '<h3>What would you like to know?</h3><p>Ask about your team, a workflow or a rule. I’ll look for the relevant project documents.</p><div class="choices">' +
            [
              "What’s slowing down this process?",
              "Which rules might be too broad?",
              "Who owns testing?",
            ]
              .map((x) => '<button type="button">' + x + "</button>")
              .join("") +
            "</div>"
          : "") +
        dialogue(chat.history) +
        (chat.job
          ? '<div class="talk"><p>' +
            esc(chat.question) +
            "</p></div>" +
            workBubble("Checking project context…")
          : "") +
        (chat.error ? '<p class="warn">' + esc(chat.error) + "</p>" : "") +
        "</div>" +
        (last?.review && last.review.rev === s.rev && !chat.job
          ? btn(
              "reviewChat",
              "Review proposed change · " + last.review.file,
              "file-diff",
              "ask",
            )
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
              (f in s.pending ? " · pending" : "") +
              "</option>",
          )
          .join("") +
        "</select></label>" +
        btn("clearChat", "Clear chat", "trash-2", "flat") +
        "</div>" +
        '<textarea placeholder="Ask anything about this project…" aria-label="Message">' +
        esc(chat.job ? "" : chat.question) +
        '</textarea><div class="gBar"><small>Shares relevant project text, changes, recent activity and chat with Codex.</small>' +
        btn("sendAI", chat.error ? "Retry" : "Send", "arrow-up", "primary") +
        "</div></div>",
    );
    const box = $(".conversation"),
      log = box.querySelector(".messages"),
      input = box.querySelector("textarea"),
      pick = box.querySelector("select");
    log.scrollTop = log.scrollHeight;
    if (chat.job) {
      box
        .querySelectorAll("input,select,textarea,button")
        .forEach((el) => (el.disabled = true));
      return trackJob(
        box,
        {
          job: chat.job,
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
              review: r.recommendation === "advice" ? null : r,
            });
            chat.question = "";
            chat.error = "";
          } else chat.error = state.message;
          display();
        },
      );
    }
    input.focus();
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
          input.focus();
        }),
    );
    box.querySelector("[data-act=clearChat]").onclick = () => {
      if (confirm("Clear this project’s chat in this browser?")) {
        localStorage.removeItem(key);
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
        showReview(last.review, last.question);
      };
    function send() {
      if (chat.job || !input.value.trim()) return;
      chat.question = input.value.trim();
      chat.file = pick.value;
      chat.job = crypto.randomUUID();
      chat.error = "";
      display(true);
    }
    enterToSend(input, send);
    box.querySelector("[data-act=sendAI]").onclick = send;
  }
  display();
}
function showReview(r, request) {
  const { file, recommendation, line } = r;
  const source = s.observed[file] || "",
    lines = source.split("\n"),
    old = lines[line - 1];
  const actionable = recommendation !== "advice";
  const names = { keep: "Keep", edit: "Edit", remove: "Remove" };
  let choice = recommendation;
  modal(
    "Codex review",
    '<small class="citation">' +
      esc(file) +
      (actionable ? " · Line " + line : "") +
      "</small>" +
      markdown(r.answer) +
      (actionable
        ? `<div class="reviewBox"><h3>Recommended · ${names[choice]}</h3><div class="options">${Object.entries(
            names,
          )
            .map(([k, v]) => btn("pick:" + k, v))
            .join(
              "",
            )}</div><div id="before"></div><label id="replacement">Proposed wording<textarea>${esc(r.replacement || old)}</textarea></label><div id="effect"></div></div>`
        : "") +
      "<label>Optional feedback" +
      (r.question ? "<p>" + esc(r.question) + "</p>" : "") +
      '<textarea name="feedback" placeholder="Tell Codex what to change or clarify…"></textarea></label>' +
      btn("refine", "Revise with Codex", "sparkles", "ask") +
      '<p id="progress" role="status"></p>',
    actionable ? "Approve change" : "",
    async () => {
      const revision = proposed();
      if (revision === source && !(file in s.pending)) {
        dialog.close();
        return toast("Kept current wording");
      }
      const state = await api("approve", { file, rev: r.rev, revision });
      apply(state);
      toast("Saved " + file);
    },
  );
  const form = dialog.querySelector("form"),
    feedback = form.elements.feedback;
  const replacement = form.querySelector("#replacement textarea");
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
    $("#effect").innerHTML =
      (choice === "remove" ? "<p>This line will be removed.</p>" : "") +
      (file in s.pending
        ? "<details open><summary>Approving resolves this entire file. Review the final text below.</summary><pre>" +
          esc(revision) +
          "</pre></details>"
        : "");
    const approve = form.querySelector("button.primary");
    approve.textContent =
      choice === "keep"
        ? "Keep current wording"
        : choice === "remove"
          ? "Approve removal"
          : "Approve edit";
    approve.disabled =
      !!feedback.value.trim() ||
      (choice === "edit" &&
        (!replacement.value.trim() || replacement.value.trim().includes("\n")));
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
      if (form.isConnected && dialog.open) showReview(result, question);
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
