let wizard = null;
const phases = ["Inventory", "Process", "Team", "Rules", "Documents", "Review"];
const draftKey = "agentswarm-import-v1";
function saveWizard() {
  if (!wizard) return;
  localStorage.setItem(draftKey, JSON.stringify(wizard));
  sessionStorage.resumeOnReload = "yes";
}
function clearWizard() {
  localStorage.removeItem(draftKey);
  delete sessionStorage.resumeOnReload;
  wizard = null;
}
function resumeWizard() {
  wizard = JSON.parse(localStorage.getItem(draftKey));
  if (!wizard) return;
  if (wizard.job) return monitorImport(wizard);
  importStep(wizard.step || 0);
}
function startImport() {
  if (localStorage.getItem(draftKey)) {
    const draft = JSON.parse(localStorage.getItem(draftKey));
    return modal(
      "Resume import?",
      "<p>" +
        esc(draft.name) +
        " · " +
        (draft.job ? "Codex review" : phases[draft.step || 0]) +
        "</p><p>Your saved selections and edits are available in this browser.</p>",
      "Resume import",
      resumeWizard,
      draft.job || draft.guideJob
        ? ""
        : btn("discardImport", "Discard draft", "", "danger"),
    );
  }
  modal(
    "Import project",
    '<button type="button" id="pickFolder">' +
      icon("folder-open") +
      '<strong>Choose a folder</strong><span>or drop a project folder here</span></button><div id="folderOptions"></div>' +
      field(
        "path",
        "Project folder path",
        "",
        "input",
        'placeholder="C:/Projects/MyApp"',
      ) +
      '<p>Scan Markdown locally. This step reads filenames and document text. It does not send content to Codex or change the source folder.</p><div id="scanning"></div>',
    "Scan folder",
    async (data) => {
      const box = $("#scanning");
      box.textContent = "Checking documents, links and duplicates…";
      data.path = cleanFolder(data.path);
      const scan = await api("inspect", data);
      if (!box.isConnected || !dialog.open) return;
      localStorage.tenetRecentFolders = JSON.stringify(
        [data.path, ...recentFolders().filter((x) => x !== data.path)].slice(
          0,
          10,
        ),
      );
      wizard = {
        ...data,
        scan,
        name: scan.name,
        digest: scan.digest,
        modes: Object.fromEntries(scan.docs.map((d) => [d.file, d.mode])),
        include: scan.docs
          .filter((d) => d.mode === "reference" && !d.file.includes("/"))
          .map((d) => d.file),
      };
      importStep(0);
    },
  );
  bindFolderPicker();
}
function importRequest() {
  const { path, name, digest, modes, include } = wizard;
  return { path, name, digest, modes, include };
}
function inventoryPage() {
  const { scan, modes, include } = wizard;
  return (
    field("name", "New working copy", wizard.name) +
    `<p>${scan.docs.length} Markdown files · ${scan.files.toLocaleString()} files to copy · ${(scan.size / 1e6).toFixed(1)} MB before archives</p>
 <div id="localIssues"></div>
 <details><summary>Excluded folders and links (${scan.skipped.length})</summary><pre>${esc(scan.skipped.join("\n") || "None")}</pre></details>
 <h3>Which documents control the project?</h3><p>Rewrite replaces an original with the managed documentation set. Reference keeps the file in place. Archive keeps only a historical copy. All original Markdown is archived in the new folder.</p>
 <div class="inventory"><div class="docChoice"><strong>Source</strong><strong>Destination</strong><strong>AI</strong></div>${scan.docs.map((d, i) => `<div class="docChoice" data-doc="${i}"><div><button type="button" data-read="${i}" class="sourceLink">${esc(d.file)}</button><small>${esc(d.title)}</small></div><select aria-label="Destination for ${esc(d.file)}" ${d.locked ? "disabled" : ""}>${["rewrite", "reference", "archive"].map((m) => '<option value="' + m + '" ' + (modes[d.file] === m ? "selected" : "") + ">" + m[0].toUpperCase() + m.slice(1) + "</option>").join("")}</select><input type="checkbox" aria-label="Include ${esc(d.file)} in AI analysis" ${modes[d.file] === "reference" ? "" : "disabled"} ${modes[d.file] === "rewrite" || (modes[d.file] === "reference" && include.includes(d.file)) ? "checked" : ""}></div>`).join("")}</div>
 <p id="coverage"></p><label>Optional context<textarea name="feedback" placeholder="Which instructions are current? What should change?">${esc(wizard.feedback)}</textarea></label>
 <p>Codex receives the selected text, reference paths and your context. Check for private material before continuing. Manual setup uses the solo template without AI.</p>`
  );
}
function readInventory() {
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
    " documents selected for Codex · " +
    chars.toLocaleString() +
    " characters";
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
    '<div class="phases">' +
    phases
      .map((label, j) =>
        i
          ? actionChip(
              "phase:" + j,
              j + 1 + "  " + label,
              "",
              i === j ? "here" : "flat",
            )
          : "<span>" + (j + 1) + " " + label + "</span>",
      )
      .join("") +
    "</div>";
  modal(
    "Import  ·  " + w.name,
    head +
      (i
        ? guidePage()
        : '<div class="gInventory">' + inventoryPage() + "</div>") +
      '<div id="importStatus" role="status"></div>',
    i === 5
      ? "Create working copy"
      : i
        ? "Continue"
        : "Audit and draft with Codex",
    async () => {
      if (i === 0) return prepare(true);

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
        const status = $("#importStatus");
        status.textContent =
          "Checking the source and creating the working copy…";
        const container = status.closest("form");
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
          container.inert = false;
          status.textContent = "";
        }
        page = "Process";
        resetFlow();
        clearWizard();
        apply(result);
        toast("Working copy created · Originals archived");
        return;
      }
      await goPhase(i + 1);
    },
    i
      ? btn("back", "Back", "arrow-left") +
          (w.undo ? actionChip("undo", "Undo AI edits", "undo-2") : "")
      : (w.inventoryBackup
          ? btn("returnDraft", "Return to draft", "arrow-left")
          : "") + btn("manual", "Manual setup"),
  );
  const form = dialog.querySelector("form");
  dialog.scrollTop = 0;
  if (!i) {
    readInventory();
    form.oninput = (e) => {
      if (e.target.tagName === "SELECT" || e.target.type === "checkbox")
        readInventory();
      if (e.target.name === "name") w.name = e.target.value;
      if (e.target.name === "feedback") w.feedback = e.target.value;
      saveWizard();
    };
  } else wireGuide(form);
  form.querySelector('.actions [data-act="close"]').textContent =
    "Save & close";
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
        return;
      }
      link.disabled = true;
      try {
        const result = await api("readSource", { ...importRequest(), file });
        row.insertAdjacentHTML(
          "beforeend",
          "<pre>" + esc(result.body) + "</pre>",
        );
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
    if (action === "back") goPhase(i - 1);
    if (action === "returnDraft") {
      const backup = w.inventoryBackup;
      Object.assign(w, backup);
      importStep(backup.step);
    }
    if (action === "manual") prepare(false);
  };
}
function resetAnalysis(w, result) {
  for (const k of [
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
      ' GPT-6.3 Astra · High <span id="elapsed"></span></div><p id="jobStatus" role="status">Checking selected documents…</p><p>Large projects can take several minutes. You can close this window or refresh. Choose Import existing project to resume. The source folder stays unchanged.</p></div>' +
      btn("close", "Continue in background", "arrow-right", "project"),
  );
  const status = $("#jobStatus"),
    elapsed = $("#elapsed");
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
          "Checking scope, ownership and conflicts, then drafting the process, team, rules and project brief.";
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
  modal(
    "Version " + version,
    "<p>" +
      esc(result.title) +
      " · " +
      new Date(result.time).toLocaleString() +
      "</p>" +
      (result.stackChange
        ? "<p>Restores these stacks: " +
          esc(result.stackNames.join(", ")) +
          ". The first will be active.</p>"
        : "") +
      (edits.map(([f, d]) => "<h3>" + esc(f) + "</h3>" + diff(d)).join("") ||
        "Managed documents match this version.") +
      "<p>Restoring writes the six managed files and project settings as a new version. Reference files and code stay untouched.</p>",
    edits.length || result.stackChange ? "Restore version" : "",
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
