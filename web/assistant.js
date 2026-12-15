const renderer = window.markdownit({ html: false, breaks: true });
// Evidence links may be local paths. Display their labels without navigating.
renderer.disable(["image", "autolink"]);
renderer.renderer.rules.link_open = () => '<span class="citation">';
renderer.renderer.rules.link_close = () => "</span>";
function markdown(text) {
  return '<div class="prose">' + renderer.render(text) + "</div>";
}

function ask(file) {
  const editable = ["docs/RULES.md", "docs/PROCESS.md", "docs/PRD.md"];
  const target =
    file ||
    (page === "Process"
      ? editable[1]
      : page === "Rules"
        ? editable[0]
        : editable.find((f) => f in s.pending) || editable[0]);
  const choices = [
    ...new Set([target, ...editable, ...Object.keys(s.pending)]),
  ];
  modal(
    "Ask Codex",
    select(
      "file",
      "Review document",
      choices.map((f) => [f, f + (f in s.pending ? " · pending" : "")]),
      target,
    ) +
      field(
        "question",
        "Question or problem",
        target in s.pending
          ? "Check this change for rule creep. What should we keep, narrow or remove?"
          : "",
        "area",
      ) +
      '<p>GPT-6.3 Astra · High reasoning. Shares project docs, pending differences and recent activity with your Codex account. You approve edits before they’re saved.</p><div id="answer" aria-live="polite"></div>',
    "Ask Codex",
    async (data) => {
      const form = dialog.querySelector("form"),
        out = form.querySelector("#answer");
      const request = data.question;
      out.textContent = "Reviewing " + data.file + "…";

      form.elements.file.disabled = form.elements.question.disabled = true;
      try {
        const response = await api("ask", {
          file: data.file,
          question: request,
        });
        if (!form.isConnected || !dialog.open) return;
        showReview(response, request);
      } catch (e) {
        out.textContent = "";
        throw e;
      } finally {
        form.elements.file.disabled = form.elements.question.disabled = false;
      }
    },
  );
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
