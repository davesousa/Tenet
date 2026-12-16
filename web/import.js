let wizard = null;
const phases = ["Inventory", "Process", "Team", "Rules", "Documents", "Review"];
const draftKey = "agentswarm-import-v1";
let importInMemory = false;
function showImportStorage() {
  const note = dialog.querySelector(".importStorage");
  if (!note) return;
  note.classList.toggle("warn", importInMemory);
  note.textContent = importInMemory
    ? "Storage full · Keep this tab open to preserve recent edits"
    : "Draft saved in this browser";
  const close = dialog.querySelector('.actions [data-act="close"]');
  if (close) close.textContent = importInMemory ? "Close" : "Save & close";
}
function saveWizard() {
  if (!wizard) return;
  try {
    localStorage.setItem(draftKey, JSON.stringify(wizard));
    sessionStorage.resumeOnReload = "yes";
    importInMemory = false;
  } catch {
    importInMemory = true;
  }
  showImportStorage();
}
function clearWizard() {
  localStorage.removeItem(draftKey);
  delete sessionStorage.resumeOnReload;
  wizard = null;
  importInMemory = false;
}
function resumeWizard() {
  if (!importInMemory) wizard = JSON.parse(localStorage.getItem(draftKey));
  if (!wizard) return;
  if (wizard.job) return monitorImport(wizard);
  guidePane =
    wizard.guideJob || wizard.proposal
      ? "chat"
      : wizard.step === 5
        ? "edit"
        : "map";
  importStep(wizard.step || 0);
}
function startImport(restart = null) {
  if (importInMemory || localStorage.getItem(draftKey)) {
    const draft = importInMemory
      ? wizard
      : JSON.parse(localStorage.getItem(draftKey));
    return modal(
      draft.reset ? "Resume onboarding from disk?" : "Resume import?",
      "<p>" +
        esc(draft.name) +
        " · " +
        (draft.job ? "Codex review" : phases[draft.step || 0]) +
        '</p><p class="importPath">' +
        esc(draft.path) +
        "</p>" +
        (importInMemory
          ? '<p class="warn">Recent edits are only available in this tab. Keep it open.</p>'
          : "<p>Resume your selections and edits in this browser. The original folder is unchanged.</p>") +
        (draft.proposal ? "<p>An AI proposal is waiting for review.</p>" : ""),
      "Resume import",
      resumeWizard,
      draft.job || draft.guideJob
        ? ""
        : btn("discardImport", "Discard draft", "", "danger"),
    );
  }
  modal(
    restart
      ? (restart.removed ? "Re-add " : "Reset ") + restart.name
      : "Import project",
    (restart
      ? "<p>Scan the current folder, including unapproved Markdown edits. Start onboarding again with a fresh audit, team, process and rules. Old settings, drafts and inactive teams won’t carry over.</p><p>Review the exact changes before replacing documents here. Tenet backs up the originals and archives the previous record on approval.</p>"
      : "<p>Manage Markdown in your existing folder or create a separate documents-only copy. Review all changes before saving. Code, assets and binaries stay in place.</p>") +
      '<button type="button" id="pickFolder">' +
      icon("folder-open") +
      '<strong>Choose a folder</strong><span>or drop a project folder here</span></button><div id="folderOptions"></div>' +
      field(
        "path",
        restart ? "Folder to read and update" : "Project folder path",
        restart?.path || "",
        "input",
        'placeholder="C:/Projects/MyApp"',
      ) +
      '<p>Scan Markdown locally. You’ll choose what to share with Codex in the next step.</p><div id="scanning" role="status"></div>',
    "Scan folder",
    async (data) => {
      const box = $("#scanning");
      box.textContent = "Checking documents, links and duplicates…";
      data.path = cleanFolder(data.path);
      if (restart) data.reset = { id: restart.id, removed: !!restart.removed };
      let scan;
      try {
        scan = await api("inspect", data);
      } finally {
        box.textContent = "";
      }
      if (!box.isConnected || !dialog.open) return;
      try {
        localStorage.tenetRecentFolders = JSON.stringify(
          [data.path, ...recentFolders().filter((x) => x !== data.path)].slice(
            0,
            10,
          ),
        );
      } catch {
        // A full recent-folder list should never block a local scan.
      }
      wizard = {
        ...data,
        path: scan.path || data.path,
        scan,
        liveImport: true,
        name: restart?.name || scan.name,
        digest: scan.digest,
        modes: Object.fromEntries(scan.docs.map((d) => [d.file, d.mode])),
        include: scan.docs
          .filter((d) => d.mode === "reference" && !d.file.includes("/"))
          .map((d) => d.file),
      };
      importStep(0);
    },
  );
  if (restart?.locked) {
    $("#pickFolder").hidden = true;
    dialog.querySelector("[name=path]").readOnly = true;
  } else bindFolderPicker();
}
function importRequest() {
  const { path, name, digest, modes, include } = wizard;
  return {
    path,
    name,
    digest,
    modes,
    include,
    reset: wizard.reset,
    teamMode: wizard.teamMode || "auto",
  };
}
function inventoryPage() {
  const { scan, modes, include } = wizard;
  return (
    '<div class="inventoryMain"><h3>Choose source documents</h3><p class="importPath">' +
    esc(wizard.path) +
    "</p>" +
    `<p>${scan.docs.length} Markdown files · ${storageSize(scan.size)} of original documents</p>
    ${
      wizard.reset
        ? ""
        : select(
            "destination",
            "Save documents to",
            [
              ["live", "Live project folder"],
              ["copy", "Separate documents-only copy"],
            ],
            wizard.liveImport ? "live" : "copy",
          )
    }
    <p id="storageEstimate"></p>
 <div id="localIssues"></div>
 <details><summary>Excluded folders and links (${scan.skipped.length})</summary><pre>${esc(scan.skipped.join("\n") || "None")}</pre></details>
 <p><strong>Rewrite</strong> uses the source for managed documents. <strong>Reference</strong> keeps its path. <strong>Archive</strong> excludes the document from active instructions. The original stays on disk. Reserved paths require Rewrite.</p>
 <button type="button" id="resetRescan">Rescan current folder</button>
 <div class="inventory"><div class="docChoice"><strong>Source</strong><strong>Destination</strong><strong>AI</strong></div>${scan.docs.map((d, i) => `<div class="docChoice" data-doc="${i}"><div><button type="button" data-read="${i}" class="sourceLink">${esc(d.file)}</button><small>${esc(d.title)}</small></div><select aria-label="Destination for ${esc(d.file)}" ${d.locked ? "disabled" : ""}>${["rewrite", "reference", "archive"].map((m) => '<option value="' + m + '" ' + (modes[d.file] === m ? "selected" : "") + ">" + m[0].toUpperCase() + m.slice(1) + "</option>").join("")}</select><input type="checkbox" aria-label="Include ${esc(d.file)} in AI analysis" ${modes[d.file] === "reference" ? "" : "disabled"} ${modes[d.file] === "rewrite" || (modes[d.file] === "reference" && include.includes(d.file)) ? "checked" : ""}></div>`).join("")}</div>
 ${scan.docs.length ? "" : "<p>No Markdown found. Manual setup creates a starter team and documents.</p>"}
 </div><div class="inventorySide">${field("name", "Project name", wizard.name)}
 <p>Only Markdown documents and Tenet records are stored. Original documents are backed up before changes.</p>
 <h3>AI context</h3><p id="coverage" role="status"></p>
 <label>Active team<select name="teamMode"><option value="auto">Use documented team or default to solo</option><option value="solo" ${wizard.teamMode === "solo" ? "selected" : ""}>Solo · One AI agent</option></select></label>
 <p>People, past teams and occasional helpers stay off the active team map.</p>
 <label>Optional context<textarea name="feedback" placeholder="Which instructions are current? What should change?">${esc(wizard.feedback)}</textarea></label>
 <p>Codex receives selected text, reference paths and your context. Check for private material before continuing.</p>
 <p>Use Manual setup for a solo template without AI.</p></div>`
  );
}
function readInventory() {
  if (!wizard.reset)
    wizard.liveImport = $("dialog [name=destination]").value === "live";
  $("#storageEstimate").textContent =
    (wizard.reset || wizard.liveImport
      ? "Approved edits go directly to this folder. Estimated original backup · "
      : "The project stays untouched. Estimated backup and reference copies · ") +
    storageSize(
      wizard.scan.size * (wizard.reset || wizard.liveImport ? 1 : 2),
    ) +
    ". Generated documents, history and metadata are additional.";
  wizard.teamMode = $("dialog [name=teamMode]").value;
  wizard.name = $("dialog [name=name]").value.trim();
  wizard.feedback = $("dialog [name=feedback]").value;
  wizard.include = [];
  let chars = 0,
    count = 0;
  document.querySelectorAll(".docChoice[data-doc]").forEach((row) => {
    const d = wizard.scan.docs[row.dataset.doc],
      mode = row.querySelector("select").value,
      tick = row.querySelector("input");
    if (wizard.modes[d.file] !== mode) tick.checked = mode === "rewrite";
    wizard.modes[d.file] = mode;
    tick.disabled = mode !== "reference";
    if (tick.checked) {
      chars += d.length;
      count++;
      if (mode === "reference") wizard.include.push(d.file);
    }
  });
  const groups = [
    ["rewrite", "To rewrite"],
    ["reference", "Reference files"],
    ["archive", "Historical files"],
  ];
  const grouped = groups
    .map(([mode, label]) => {
      const rows = wizard.scan.issues.filter(
        (issue) => (wizard.modes[issue.source] || "rewrite") === mode,
      );
      const sorted = rows.sort(
        (a, b) =>
          Number(a.kind === "Scope check") - Number(b.kind === "Scope check"),
      );
      return rows.length
        ? "<details><summary>" +
            label +
            " · " +
            rows.length +
            " review flags</summary>" +
            findings(sorted) +
            "</details>"
        : "";
    })
    .join("");
  if ($("#localIssues").innerHTML !== grouped)
    $("#localIssues").innerHTML = grouped;
  $("#coverage").textContent =
    count +
    (count === 1 ? " document" : " documents") +
    " selected for Codex · " +
    chars.toLocaleString() +
    (chars === 1 ? " character" : " characters") +
    (chars > 100000
      ? " · Large selections may use multiple AI calls and excerpts."
      : "");
}
function importStep(i) {
  const w = wizard;
  if (!i && w.step && w.p)
    w.inventoryBackup = structuredClone({
      ...importRequest(),
      feedback: w.feedback,
      step: w.step,
    });
  w.step = i;
  saveWizard();
  const head =
    '<div class="importMeta"><span class="importStorage" role="status"></span><span>Original folder unchanged</span></div>' +
    '<div class="phases" role="group" aria-label="Import steps">' +
    phases
      .map((label, j) =>
        i
          ? actionChip(
              "phase:" + j,
              j + 1 + "  " + label,
              "",
              i === j ? "here" : "flat",
            )
          : '<span class="' +
            (j === 0 ? "here" : "") +
            '">' +
            (j + 1) +
            " " +
            label +
            "</span>",
      )
      .join("") +
    "</div>";
  modal(
    (w.reset ? "Restart onboarding · " : "Import  ·  ") + w.name,
    head +
      (i ? comparisonBar(w) : "") +
      (i
        ? guidePage()
        : '<div class="gInventory">' + inventoryPage() + "</div>") +
      '<div id="importStatus" role="status"></div>',
    i === 5
      ? w.reset || w.liveImport
        ? "Compare with disk"
        : "Create documents-only copy"
      : i
        ? "Continue to " + phases[i + 1]
        : "Audit and draft with Codex",
    async () => {
      if (i === 0) return prepare(true);
      if (dialog.querySelector(".originalView")) return;

      if (i === 5) {
        if (w.proposal)
          throw Error("Apply or discard the pending proposal first.");
        if (
          checkPaths(w.p.flow).some(
            (t) =>
              t.problem.startsWith("No path") || t.problem.includes("no path"),
          )
        )
          throw Error("Fix disconnected process steps before importing.");
        if (w.reset || w.liveImport) return reviewReset(w);
        const status = $("#importStatus");
        status.textContent =
          "Checking the source and creating the working copy…";

        const container = status.closest("form");
        const preventClose = (event) => event.preventDefault();
        dialog.addEventListener("cancel", preventClose);
        container.inert = true;
        let result;
        try {
          result = await api("import", {
            ...importRequest(),
            p: w.p,
            preview: w.preview,
            edits: w.edits,
          });
        } finally {
          dialog.removeEventListener("cancel", preventClose);
          container.inert = false;
          status.textContent = "";
        }
        page = "Process";
        resetFlow();
        clearWizard();
        apply(result);

        toast("Copy only · Choose Link live to update your original folder");
        return;
      }
      await goPhase(i + 1);
    },
    i
      ? btn("back", "Back", "arrow-left") +
          (w.undo && !w.proposal
            ? actionChip("undo", "Undo AI edits", "undo-2")
            : "")
      : (w.inventoryBackup
          ? btn("returnDraft", "Return to draft", "arrow-left")
          : "") + btn("manual", "Manual setup"),
  );
  const form = dialog.querySelector("form");
  dialog.scrollTop = 0;
  form.querySelector(".phases .here").setAttribute("aria-current", "step");
  form
    .querySelector(".phases .here")
    .scrollIntoView({ block: "nearest", inline: "nearest" });
  showImportStorage();
  if (!i) {
    readInventory();
    form.querySelector("#resetRescan").onclick = async () => {
      if (
        !confirm(
          "Rescan from disk? This replaces the onboarding draft and document choices. Your files and current Tenet project stay unchanged.",
        )
      )
        return;
      try {
        const scan = await api("inspect", { path: w.path, reset: w.reset });
        if (!dialog.open || !form.isConnected) return;
        wizard = {
          path: scan.path || w.path,
          liveImport: w.liveImport,
          reset: w.reset,
          name: w.name,
          scan,
          digest: scan.digest,
          modes: Object.fromEntries(scan.docs.map((d) => [d.file, d.mode])),
          include: scan.docs
            .filter((d) => d.mode === "reference" && !d.file.includes("/"))
            .map((d) => d.file),
        };
        importStep(0);
      } catch (e) {
        form.querySelector("#error").textContent = e.message;
      }
    };
    form.oninput = (e) => {
      if (e.target.tagName === "SELECT" || e.target.type === "checkbox")
        readInventory();
      if (e.target.name === "name") w.name = e.target.value;
      if (e.target.name === "feedback") w.feedback = e.target.value;
      saveWizard();
    };
  } else {
    wireGuide(form);
    wireComparison(form, w);
  }
  async function prepare(ai) {
    if (!form.reportValidity()) return;
    if (
      w.p &&
      !confirm(
        "Rebuild from the inventory? This replaces the current draft, chat and edits.",
      )
    )
      return;
    readInventory();
    if (ai) {
      w.job = crypto.randomUUID();
      w.started = Date.now();
      saveWizard();
      return monitorImport(w, true);
    }
    const status = $("#importStatus");
    status.textContent = ai
      ? "Checking scope, ownership and conflicts. Drafting your process, team and rules…"
      : "Preparing starter documents…";
    form
      .querySelectorAll("input,select,textarea,button:not([data-act=close])")
      .forEach((el) => {
        if (!el.disabled) {
          el.disabled = true;
          el.dataset.lock = "1";
        }
      });
    try {
      const result = await api("prepare", {
        ...importRequest(),
        ai,
        feedback: w.feedback,
      });
      if (!form.isConnected || !dialog.open) return;
      resetAnalysis(w, result);
      importStep(1);
    } catch (e) {
      status.textContent = e.message;
    } finally {
      form
        .querySelectorAll("[data-lock]")
        .forEach((el) => (el.disabled = false));
    }
  }
  form.onclick = async (e) => {
    const link = e.target.closest("[data-read]");
    if (link) {
      const file = w.scan.docs[link.dataset.read].file;
      const row = link.closest(".docChoice");
      if (row.querySelector("pre")) {
        row.querySelector("pre").remove();
        link.setAttribute("aria-expanded", "false");
        return;
      }
      link.disabled = true;
      try {
        const result = await api("readSource", { ...importRequest(), file });
        row.insertAdjacentHTML(
          "beforeend",
          "<pre>" + esc(result.body) + "</pre>",
        );
        link.setAttribute("aria-expanded", "true");
      } catch (err) {
        form.querySelector("#importStatus").textContent = err.message;
      } finally {
        link.disabled = false;
      }
      return;
    }
    const [action, index] = (
      e.target.closest("button")?.dataset.act || ""
    ).split(":");
    if (action === "back") await goPhase(i - 1);
    if (action === "returnDraft") {
      const backup = w.inventoryBackup;
      Object.assign(w, backup);
      importStep(backup.step);
    }
    if (action === "manual") prepare(false);
  };
}
async function reviewReset(w) {
  const request = {
    ...importRequest(),
    p: w.p,
    preview: w.preview,
    edits: w.edits,
  };
  const form = dialog.querySelector("form");
  const plan = await api("resetPreview", request);
  if (!form.isConnected || !dialog.open) return;
  const files = Object.entries(plan.changes);
  modal(
    "Confirm onboarding from disk",
    "<p>Tenet will manage this folder directly.</p><pre>" +
      esc(w.path) +
      "</pre><p>" +
      files.length +
      " files will change. " +
      (w.reset ? "The existing project record will be archived. " : "") +
      "Original Markdown backup · " +
      storageSize(w.scan.size) +
      ". Code and unlisted files stay in place.</p>" +
      files
        .map(
          ([name, patch]) =>
            "<details><summary>" +
            esc(name) +
            "</summary>" +
            diff(patch, "On disk", "New version") +
            "</details>",
        )
        .join("") +
      (plan.untouched.length
        ? "<details><summary>Other files kept on disk</summary><pre>" +
          esc(plan.untouched.join("\n")) +
          "</pre></details>"
        : ""),
    files.length ? "Back up and apply changes" : "Finish onboarding",
    async () => {
      let result;
      try {
        result = await api("resetProject", { ...request, token: plan.token });
      } catch (error) {
        if (!error.message.includes("Source changed")) throw error;
        importStep(0);
        $("#importStatus").textContent =
          "A source document changed. Choose Rescan current folder to restart from the latest files.";
        return;
      }
      clearWizard();
      page = "Process";
      resetFlow();
      apply(result);
      toast("Documents saved · Connected to the selected folder");
    },
    btn("backToReset", "Back to review", "arrow-left"),
  );
  dialog.querySelector('[data-act="backToReset"]').onclick = (e) => {
    e.stopPropagation();
    importStep(5);
  };
}
function resetAnalysis(w, result) {
  guidePane = "map";
  for (const k of [
    "original",
    "manual",
    "teamNote",
    "mapJob",
    "inventoryBackup",
    "failed",
    "applied",
    "history",
    "edits",
    "proposal",
    "search",
    "undo",
    "question",
    "at",
    "preview",
  ])
    delete w[k];
  Object.assign(w, result);
}
async function monitorImport(w, launch = false) {
  const job = w.job;
  modal(
    "Reviewing " + w.name,
    '<div class="jobBox"><div class="jobHead">' +
      icon("sparkles") +
      ' GPT-6.3 Astra · High <span id="elapsed"></span></div><p id="jobStatus" role="status">Checking selected documents…</p><p>Large projects can take several minutes. Choose Import existing project to resume. The source folder stays unchanged.</p><p class="importStorage" role="status"></p></div>' +
      btn("close", "Continue in background", "arrow-right", "project"),
  );
  const status = $("#jobStatus"),
    elapsed = $("#elapsed");
  showImportStorage();
  let lost = false;
  const timer = setInterval(() => {
    if (!dialog.open || !status.isConnected) {
      clearInterval(timer);
      return;
    }
    const secs = Math.max(0, Math.floor((Date.now() - w.started) / 1000));
    elapsed.textContent =
      Math.floor(secs / 60) + "m " + String(secs % 60).padStart(2, "0") + "s";
  }, 500);
  try {
    while (wizard === w && w.job === job) {
      let state;
      try {
        state = launch
          ? await api("startImport", {
              ...importRequest(),
              job,
              ai: true,
              feedback: w.feedback,
            })
          : await api("importStatus", { job });
        launch = false;
      } catch (e) {
        lost = true;
        status.textContent =
          "Reconnecting to the local app. Your selections are saved.";
        if (!dialog.open || !status.isConnected) return;
        await new Promise((resolve) => setTimeout(resolve, 2500));
        continue;
      }
      if (!dialog.open || !status.isConnected || wizard !== w) return;
      if (state.state === "running") {
        status.textContent =
          (lost ? "Reconnected. " : "") +
          (state.progress ||
            "Checking scope, ownership and conflicts, then drafting the process, team, rules and project brief.");
        lost = false;
        await new Promise((resolve) => setTimeout(resolve, 2000));
        if (!dialog.open || !status.isConnected) return;
        continue;
      }
      delete w.job;
      if (state.state === "ready") {
        resetAnalysis(w, state.result);
        importStep(1);
      } else {
        importStep(0);
        $("#importStatus").textContent =
          state.message +
          " Your selections are saved. You can retry or choose manual setup.";
        dialog.querySelector("button.primary").textContent = "Retry with Codex";
        const inventory = $(".gInventory");
        inventory.scrollTop = inventory.scrollHeight;
      }
      api("forgetImport", { job }).catch(() => {});
      return;
    }
  } finally {
    clearInterval(timer);
  }
}
async function compareVersion(version) {
  const result = await api("compare", { version });
  const edits = Object.entries(result.changes);
  const blocked = Object.keys(s.pending).length > 0;
  modal(
    "Compare version " + version,
    '<div class="versionCompare"><p>' +
      esc(result.title) +
      " · " +
      new Date(result.time).toLocaleString() +
      "</p>" +
      (result.stackChange
        ? "<p>Restores these stacks: " +
          esc(result.stackNames.join(", ")) +
          ". The first will be active.</p>"
        : "") +
      "<h3>Current version " +
      s.rev +
      " → Version " +
      version +
      "</h3>" +
      (edits
        .map(
          ([f, d], i) =>
            "<details" +
            (i ? "" : " open") +
            "><summary>" +
            esc(f) +
            "</summary>" +
            diff(d, "Current version", "Version " + version) +
            "</details>",
        )
        .join("") || "Managed documents match this version.") +
      "<p>Restoring saves the listed changes, including any versioned references, and project settings as a new revision. Code, archives and browser layout stay untouched.</p>" +
      (blocked
        ? '<p class="warn">Resolve external changes before restoring this version.</p>' +
          btn("page:Changes", "Review external changes", "arrow-right")
        : "") +
      "</div>",
    !blocked && (edits.length || result.stackChange)
      ? "Restore as new version"
      : "",
    async () => {
      apply(await api("rollback", { version }));
      toast("Version restored");
    },
  );
}

const recentFolders = () => JSON.parse(localStorage.tenetRecentFolders || "[]");
function cleanFolder(value) {
  const raw = value.trim().replace(/^"|"$/g, "");
  if (!raw.startsWith("file://")) return raw;
  const url = new URL(raw);
  if (url.hostname)
    return "//" + url.hostname + decodeURIComponent(url.pathname);
  return decodeURIComponent(url.pathname).replace(/^\/(?=[A-Za-z]:)/, "");
}
function bindFolderPicker() {
  const picker = $("#pickFolder"),
    form = picker.closest("form"),
    input = form.elements.path,
    status = $("#scanning"),
    options = $("#folderOptions"),
    scan = form.querySelector("button.primary");
  function setPath(value) {
    input.value = cleanFolder(value);
    options.replaceChildren();
    status.textContent = "Check the path, then choose Scan folder.";
  }
  async function busy(message, fn) {
    if (picker.disabled) return;
    picker.disabled = scan.disabled = input.disabled = true;
    status.textContent = message;
    form.querySelector("#error").textContent = "";
    options.replaceChildren();
    try {
      await fn();
    } catch (e) {
      status.textContent =
        e.message + " Use Choose a folder to select it directly.";
    } finally {
      picker.disabled = scan.disabled = input.disabled = false;
    }
  }
  picker.onclick = () =>
    busy("Waiting for the system folder picker…", async () => {
      const result = await api("pickFolder", {
        initial: input.value || recentFolders()[0] || "",
      });
      if (result.path) setPath(result.path);
      else status.textContent = "";
    });
  dialog.addEventListener("dragover", hover);
  dialog.addEventListener("drop", drop);
  const observer = new MutationObserver(() => {
    if (!picker.isConnected) {
      dialog.removeEventListener("dragover", hover);
      dialog.removeEventListener("drop", drop);
      observer.disconnect();
    }
  });
  observer.observe(dialog, { childList: true });
  function hover(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    picker.classList.add("over");
  }
  form.ondragleave = (e) => {
    if (!form.contains(e.relatedTarget)) picker.classList.remove("over");
  };
  function drop(e) {
    e.preventDefault();
    picker.classList.remove("over");
    const data = e.dataTransfer,
      files = data.files,
      entry = data.items[0]?.webkitGetAsEntry?.();
    const raw =
      files[0]?.path ||
      data.getData("text/uri-list").split("\n")[0] ||
      data.getData("text/plain");
    busy("Locating the dropped folder…", async () => {
      input.value = "";
      if (files.length > 1 || entry?.isFile)
        throw Error("Drop one folder at a time.");
      if (raw && /^(file:\/\/|[A-Za-z]:[\\/]|\/)/.test(raw)) {
        setPath(raw);
        return;
      }
      if (!entry?.isDirectory)
        throw Error("This browser did not provide a folder.");
      const entries = await new Promise((resolve, reject) =>
        entry.createReader().readEntries(resolve, reject),
      );
      const { paths } = await api("matchFolder", {
        name: entry.name,
        entries: entries.slice(0, 100).map((x) => x.name),
        recent: recentFolders(),
      });
      if (!paths.length)
        throw Error("Your browser hid the location of " + entry.name + ".");
      if (paths.length === 1) return setPath(paths[0]);
      status.textContent =
        "Several folders match. Select the correct path above.";
      for (const path of paths) {
        const button = document.createElement("button");
        button.className = "project";
        button.type = "button";
        button.textContent = path;
        button.onclick = () => setPath(path);
        options.append(button);
      }
    });
  }
}

function comparisonBar(w) {
  const manual = w.manual ?? w.summary?.startsWith("Manual draft");
  return `<div class="comparisonBar"><div role="group" aria-label="Compare with source">
  <button type="button" data-version="draft" aria-pressed="true">${manual ? "Draft" : "Optimized"}</button>
  <button type="button" data-version="original" aria-pressed="false">Original</button></div>
  <span role="status">${manual ? "Starter draft with your edits" : w.step === 5 ? (w.reset || w.liveImport ? "Preview of proposed documents" : "Preview of the new copy") : "Proposed version with your edits"}</span></div>`;
}

function wireComparison(form, w) {
  const bar = form.querySelector(".comparisonBar"),
    note = bar.querySelector("span"),
    draftNote = note.textContent;
  const actions = form.querySelector(":scope > .actions");
  const submit = actions.querySelector(".primary"),
    label = submit.textContent;
  const draft = bar.querySelector("[data-version=draft]"),
    original = bar.querySelector("[data-version=original]");
  const step = w.step,
    key = guideKeys[step];
  let view,
    at = 0;
  function mode(show) {
    form.classList.toggle("readingOriginal", show);
    draft.setAttribute("aria-pressed", String(!show));
    original.setAttribute("aria-pressed", String(show));
    note.textContent = show ? "Read only · Source folder" : draftNote;
    submit.disabled = show;
    submit.textContent = show ? "Viewing original" : label;
    form.querySelector(".guideGrid").inert = show;
  }
  draft.onclick = () => {
    if (!view) return;
    view.remove();
    view = null;
    mode(false);
  };
  original.onclick = async () => {
    if (view || w.guideJob) return;
    mode(true);
    view = document.createElement("section");
    view.className = "originalView";
    bar.after(view);
    const target = view;
    target.textContent = "Checking original files…";
    try {
      // Older drafts predate the comparison map. Verify the inventory before showing any map.
      const local = await api("originalView", importRequest());
      if (view !== target || !target.isConnected) return;
      w.original = { ...w.original, ...local };
      renderOriginal();
    } catch (e) {
      target.textContent = e.message;
    }
  };
  function renderOriginal(launch = false) {
    const data = w.original?.[key],
      rows = data?.nodes || [];
    const nodes = rows.map((n, j) => ({
      ...n,
      id: n.name,
      color: j % 7,
      text: n.quote,
    }));
    if (at >= nodes.length) at = 0;
    const files = w.scan.docs.map((d) => d.file);
    const preferred =
      step > 3
        ? currentItems()[w.at]
        : ["", "docs/PROCESS.md", "docs/TEAM.md", "docs/RULES.md"][step];
    const match = files.find(
      (f) => f.toLowerCase() === preferred?.toLowerCase(),
    );
    const fallback =
      files.find(
        (f) => f.toLowerCase() === preferred?.split("/").pop().toLowerCase(),
      ) ||
      files.find((f) => f.toLowerCase() === "agents.md") ||
      files.find((f) => w.modes[f] === "rewrite") ||
      files[0];
    const file = nodes[at]?.file || match || fallback;
    const map = nodes.length > 0;
    const pane = view;
    pane.innerHTML = `<div class="gLeft">
      <div class="gBar"><strong>Original ${esc(phases[step])}</strong></div>
      ${
        map
          ? `<p>${esc(data.method)} · ${nodes.length} items. Select one to see the source passage.${data.method === "AI reconstruction" ? " Verify the inferred connections against the text." : ""}</p>`
          : `<p>${!match ? "No matching " + esc(preferred) + " in the source. Browse the files below." : key ? "No structured map found. Read the original text below." : "Select a file to read its original text."}</p>`
      }
      <div class="gMap ${map && step < 3 ? "dots" : "gList"}">${map ? guideMap(nodes, at, true) : files.map((f, j) => `<button type="button" data-file="${j}">${esc(f)}</button>`).join("")}</div>
      ${w.mapJob ? workBubble("Mapping original instructions…") : key && !map && files.length ? `<div class="mapOffer"><p>AI can reconstruct the documented process, roles and rules from files selected for analysis. This sends those texts to Codex and leaves the draft unchanged.</p><button type="button" id="mapSources">Map original with AI</button></div>` : ""}
      <div class="mapError" role="alert"></div>
      </div><div class="sourceReader"><label>Original file<select aria-label="Original file">${files.map((f, j) => `<option value="${j}">${esc(f)} · ${esc(w.modes[f])}</option>`).join("")}</select></label><pre></pre></div>`;
    const picker = pane.querySelector("select"),
      body = pane.querySelector("pre"),
      error = pane.querySelector(".mapError");
    let request = 0;
    async function read(f, quote) {
      const id = ++request;
      picker.value = String(files.indexOf(f));
      pane
        .querySelectorAll("[data-file]")
        .forEach((b) =>
          b.classList.toggle("chosen", files[b.dataset.file] === f),
        );
      body.textContent = f ? "Loading source…" : "No original Markdown files.";
      if (!f) return;
      try {
        const { body: text } = await api("readSource", {
          ...importRequest(),
          file: f,
        });
        if (request !== id || !body.isConnected) return;
        const start = quote ? text.indexOf(quote) : -1;
        if (start < 0) {
          body.textContent = text;
          body.scrollTop = 0;
        } else {
          const mark = document.createElement("mark");
          mark.textContent = quote;
          body.replaceChildren(
            text.slice(0, start),
            mark,
            text.slice(start + quote.length),
          );
          mark.scrollIntoView({ block: "center", inline: "nearest" });
        }
      } catch (e) {
        if (request === id) body.textContent = e.message;
      }
    }
    picker.onchange = () => {
      pane.querySelector(".gMap .chosen")?.classList.remove("chosen");
      read(files[picker.value]);
    };
    pane
      .querySelectorAll("[data-file]")
      .forEach((b) => (b.onclick = () => read(files[b.dataset.file])));
    pane.querySelectorAll("[data-guide]").forEach((b) => {
      const index = +b.dataset.guide.split(":")[1];
      delete b.dataset.guide;
      b.onclick = () => {
        at = index;
        pane.querySelector(".gMap .chosen")?.classList.remove("chosen");
        b.classList.add("chosen");
        read(nodes[at].file, nodes[at].quote);
      };
    });
    pane
      .querySelector(".gMap .chosen")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
    read(file, nodes[at]?.quote);
    const generate = pane.querySelector("#mapSources");
    if (generate)
      generate.onclick = () => {
        w.mapJob = crypto.randomUUID();
        saveWizard();
        renderOriginal(true);
      };
    if (w.mapJob)
      trackJob(
        pane,
        { ...importRequest(), job: w.mapJob, mapOriginal: true },
        launch ? "startImport" : "",
        (result) => {
          delete w.mapJob;
          if (result.state === "ready")
            w.original = { ...w.original, ...result.result };
          saveWizard();
          renderOriginal();
          if (result.state !== "ready" || !w.original?.[key])
            pane.querySelector(".mapError").textContent =
              result.message ||
              "No verifiable map for this section. Use the original files.";
        },
      );
  }
}

function storageSize(bytes) {
  if (bytes < 1024) return bytes + " B";
  const unit = Math.min(3, Math.floor(Math.log(bytes) / Math.log(1024)));
  return (
    (bytes / 1024 ** unit).toFixed(2) + " " + ["B", "KiB", "MiB", "GiB"][unit]
  );
}
async function projectStorage() {
  modal("Project storage", workBubble("Measuring Tenet folders…"));
  const form = dialog.querySelector("form");
  const rows = await api("storage");
  if (!form.isConnected || !dialog.open) return;
  const total = (row) => row.docs + row.other + row.metadata;
  modal(
    "Project storage",
    "<h3>" +
      storageSize(rows.reduce((n, row) => n + total(row), 0)) +
      " in project storage</h3><p>File sizes inside Tenet, including previous projects. External live folders are excluded. Unregistered folders with a Tenet archive are included. Links are skipped.</p>" +
      rows
        .map(
          (row, i) =>
            "<article><small>" +
            esc(row.status) +
            "</small><h3>" +
            esc(row.name) +
            " · " +
            storageSize(total(row)) +
            "</h3><p>Records, backups and history · " +
            storageSize(row.metadata) +
            "<br>Local Markdown · " +
            storageSize(row.docs) +
            "<br>Other local files · " +
            storageSize(row.other) +
            "</p>" +
            (row.folder ? "<pre>" + esc(row.folder) + "</pre>" : "") +
            (row.legacy
              ? '<button type="button" data-clean="' +
                i +
                '">Check for duplicates</button>'
              : "") +
            (row.orphan
              ? '<p>No project record. If this import failed and you no longer need the copy, you can delete the entire folder.</p><button type="button" class="danger" data-discard="' +
                i +
                '">Delete failed import…</button>'
              : "") +
            "</article>",
        )
        .join(""),
  );
  for (const button of dialog.querySelectorAll("[data-clean]")) {
    button.onclick = () => compareLegacy(rows[Number(button.dataset.clean)]);
  }
  for (const button of dialog.querySelectorAll("[data-discard]")) {
    button.onclick = () => reviewDiscard(rows[Number(button.dataset.discard)]);
  }
}
async function reviewDiscard(row) {
  modal("Checking failed import", workBubble("Checking folder contents…"));
  const form = dialog.querySelector("form");
  const project = row.id;
  try {
    const preview = await api("discardPreview", { project });
    if (!form.isConnected || !dialog.open) return;
    modal(
      "Delete failed import?",
      "<p>Permanently delete " +
        preview.count.toLocaleString() +
        " files · " +
        storageSize(preview.size) +
        "</p><pre>" +
        esc(preview.folder) +
        '</pre><p class="warn">This deletes everything in this folder, including documents, hidden files, archives and any unique work. Tenet has no original path for this copy and cannot undo deletion.</p>' +
        "<p>Check the path above. If unsure, go back and choose Check for duplicates instead.</p>" +
        field(
          "confirm",
          "Type " + row.name + " to confirm",
          "",
          "input",
          'autocomplete="off"',
        ),
      "Permanently delete folder",
      async ({ confirm }) => {
        if (confirm !== row.name) throw Error("Enter the exact folder name.");
        modal(
          "Deleting failed import",
          workBubble("Rechecking and deleting " + esc(row.name) + "…") +
            "<p>Large folders can take several minutes. Closing this window won’t cancel deletion.</p>",
        );
        const current = dialog.querySelector("form");
        try {
          const result = await api("discardApply", {
            project,
            confirm,
            token: preview.token,
          });
          if (!current.isConnected || !dialog.open)
            return toast("Deleted " + row.name);
          modal(
            "Failed import deleted",
            "<p>Removed " +
              result.count.toLocaleString() +
              " files · " +
              storageSize(result.size) +
              "</p><pre>" +
              esc(preview.folder) +
              "</pre>" +
              btn("storage", "Refresh storage", "refresh-cw"),
          );
        } catch (error) {
          if (!current.isConnected || !dialog.open) return toast(error.message);
          modal(
            "Deletion stopped",
            "<p>" +
              esc(error.message) +
              "</p>" +
              btn("storage", "Refresh storage", "refresh-cw"),
          );
        }
      },
      btn("storage", "Back to storage", "arrow-left"),
    );
  } catch (error) {
    if (form.isConnected && dialog.open)
      modal(
        "Cannot delete this copy",
        "<p>" +
          esc(error.message) +
          "</p>" +
          btn("storage", "Back to storage", "arrow-left"),
      );
  }
}
function compareLegacy(row) {
  modal(
    "Compare legacy copy",
    "<p>Tenet copy</p><pre>" +
      esc(row.folder) +
      "</pre>" +
      field("source", "Original project folder", row.source) +
      btn("storagePick", "Choose original folder", "folder-open") +
      "<p>Close apps using the copy. Tenet checks matching paths byte for byte. This can take several minutes. Comparison alone removes nothing.</p>",
    "Compare files",
    ({ source }) => cleanupJob(row, cleanFolder(source)),
    btn("storage", "Back to storage", "arrow-left"),
  );
  dialog.querySelector('[data-act="storagePick"]').onclick = async (e) => {
    e.stopPropagation();
    const field = dialog.querySelector("[name=source]");
    try {
      const result = await api("pickFolder", {
        initial: field.value || recentFolders()[0] || "",
      });
      if (result.path) field.value = result.path;
    } catch (error) {
      dialog.querySelector("#error").textContent = error.message;
    }
  };
}
function cleanupJob(row, source, token) {
  modal(
    token ? "Cleaning legacy copy" : "Comparing files",
    '<div id="cleanupJob">' +
      workBubble("Checking duplicates…") +
      "</div><p>Keep this window open. Closing it won’t stop a running job.</p>",
  );
  trackJob(
    $("#cleanupJob"),
    { job: crypto.randomUUID(), project: row.id, source, token },
    token ? "cleanupApply" : "cleanupPreview",
    (state) => {
      if (state.state === "failed")
        return modal(
          "Check storage",
          "<p>" +
            esc(state.message) +
            "</p>" +
            btn("storage", "Refresh storage", "refresh-cw"),
        );
      const result = state.result;
      if (token)
        return modal(
          "Cleanup finished",
          "<p>Removed " +
            result.count +
            " duplicate files · " +
            storageSize(result.size) +
            ". Skipped " +
            result.skipped +
            " other files.</p>" +
            btn("storage", "Refresh storage", "refresh-cw"),
        );
      const count = result.paths.length;
      modal(
        count ? "Review duplicate files" : "No matching duplicates",
        "<p>" +
          count +
          " identical files · " +
          storageSize(result.size) +
          ". " +
          result.skipped +
          " other files skipped.</p><p>Keep originals here</p><pre>" +
          esc(source) +
          "</pre><p>Remove duplicates only from</p><pre>" +
          esc(row.folder) +
          "</pre>" +
          (count
            ? "<details><summary>Review all " +
              count +
              " paths</summary><pre>" +
              esc(result.paths.join("\n")) +
              '</pre></details><p class="warn">This permanently removes the listed duplicates from the copy after comparing again. Markdown and Tenet records stay intact.</p>'
            : "") +
          btn("storage", "Back to storage", "arrow-left"),
        count ? "Delete verified duplicates" : "",
        () => cleanupJob(row, source, result.token),
      );
    },
  );
}
