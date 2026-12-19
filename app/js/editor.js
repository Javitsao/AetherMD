(function () {
  "use strict";

  window.Aether = window.Aether || {};

  let isOpen = false;
  let isFeatureEnabled = false;
  let debounceTimer = null;
  let handlers = {
    onChange: () => {},
    onSave: async () => {},
  };

  function updateGutter() {
    const ta = document.getElementById("editor-textarea");
    const gutter = document.getElementById("editor-gutter");
    if (!ta || !gutter) return;
    const count = ta.value.split("\n").length;
    const lines = [];
    for (let i = 1; i <= count; i++) lines.push(i);
    gutter.textContent = lines.join("\n");
  }

  function setDirty(dirty) {
    const dot = document.getElementById("editor-dirty-dot");
    if (dot) dot.classList.toggle("hidden", !dirty);
  }

  function loadContent(content, dirty) {
    const ta = document.getElementById("editor-textarea");
    if (!ta) return;
    if (ta.value !== content) {
      ta.value = content || "";
      updateGutter();
    }
    setDirty(Boolean(dirty));
  }

  function setFeatureEnabled(enabled) {
    isFeatureEnabled = Boolean(enabled);
    const btn = document.getElementById("btn-toggle-editor");
    if (btn) btn.classList.toggle("hidden", !isFeatureEnabled);
    if (!isFeatureEnabled && isOpen) {
      setSplitOpen(false);
    }
  }

  function setSplitOpen(open) {
    if (open && !isFeatureEnabled) return;
    isOpen = Boolean(open);
    const pane = document.getElementById("editor-pane");
    const resizer = document.getElementById("split-resizer");
    const btn = document.getElementById("btn-toggle-editor");

    pane?.classList.toggle("hidden", !isOpen);
    resizer?.classList.toggle("hidden", !isOpen);
    btn?.classList.toggle("active", isOpen);

    if (isOpen) {
      updateGutter();
      document.getElementById("editor-textarea")?.focus();
    }
  }

  function applyFormat(fmt) {
    const ta = document.getElementById("editor-textarea");
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const sel = ta.value.slice(start, end) || "文字";
    let insert = sel;

    switch (fmt) {
      case "bold":
        insert = `**${sel}**`;
        break;
      case "italic":
        insert = `*${sel}*`;
        break;
      case "code":
        insert = `\`${sel}\``;
        break;
      case "link":
        insert = `[${sel}](https://)`;
        break;
      case "alert":
        insert = `\n> [!TIP]\n> ${sel}\n`;
        break;
      case "table":
        insert = `\n| 欄位 A | 欄位 B | 欄位 C |\n| :--- | :--- | :--- |\n| 項目 1 | 說明 | 狀態 |\n`;
        break;
      case "mermaid":
        insert = `\n\`\`\`mermaid\nflowchart LR\n    A[開始] --> B[處理中]\n    B --> C[完成]\n\`\`\`\n`;
        break;
    }

    ta.setRangeText(insert, start, end, "end");
    ta.focus();
    ta.dispatchEvent(new Event("input"));
  }

  function init(callbacks) {
    handlers = { ...handlers, ...(callbacks || {}) };
    const ta = document.getElementById("editor-textarea");
    const gutter = document.getElementById("editor-gutter");
    const resizer = document.getElementById("split-resizer");
    const pane = document.getElementById("editor-pane");

    ta?.addEventListener("input", () => {
      updateGutter();
      setDirty(true);
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        handlers.onChange(ta.value);
      }, 120);
    });

    ta?.addEventListener("scroll", () => {
      if (gutter) gutter.scrollTop = ta.scrollTop;
    });

    ta?.addEventListener("keydown", (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        const s = ta.selectionStart;
        const end = ta.selectionEnd;
        ta.setRangeText("  ", s, end, "end");
        ta.dispatchEvent(new Event("input"));
      }
    });

    document.querySelectorAll(".fmt-btn").forEach((btn) => {
      btn.addEventListener("click", () => applyFormat(btn.getAttribute("data-fmt")));
    });

    document.getElementById("btn-save-file")?.addEventListener("click", () => handlers.onSave());
    document.getElementById("btn-toggle-editor")?.addEventListener("click", () => setSplitOpen(!isOpen));

    // Resizable split divider
    let dragging = false;
    resizer?.addEventListener("mousedown", (e) => {
      e.preventDefault();
      dragging = true;
      resizer.classList.add("dragging");
    });

    window.addEventListener("mousemove", (e) => {
      if (!dragging || !pane) return;
      const stage = document.getElementById("main-stage");
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const width = Math.min(rect.width - 280, Math.max(260, e.clientX - rect.left));
      pane.style.width = `${width}px`;
    });

    window.addEventListener("mouseup", () => {
      if (dragging) {
        dragging = false;
        resizer?.classList.remove("dragging");
      }
    });
  }

  window.Aether.editor = {
    init,
    loadContent,
    setDirty,
    setFeatureEnabled,
    setSplitOpen,
    isSplitOpen: () => isOpen,
    isFeatureEnabled: () => isFeatureEnabled,
  };
})();
