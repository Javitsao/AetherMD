(function () {
  "use strict";

  window.Aether = window.Aether || {};

  const SETTINGS_KEY = "aethermd.settings.v1";
  const RECENTS_KEY = "aethermd.recents.v1";

  const DEFAULT_SETTINGS = {
    style: "precision",       // "precision" | "cyberhud"
    theme: "obsidian",        // "obsidian" | "alabaster" | "oled" | "cyber"
    fontFamily: "sans",       // "sans" | "serif" | "mono"
    fontSize: 16.5,
    readingWidth: "comfort",  // "focus" | "comfort" | "full"
    showTelemetry: true,
    showRadar: true,
    enableSpotlight: true,
    enableEditor: false,      // Read-First by default, toggleable in Settings
    zenMode: false,
  };

  const state = {
    settings: loadSettings(),
    tabs: [],           // { id, path, title, content, savedContent, dirty, scrollTop, virtual }
    activeTabId: null,
    workspaceRoot: null,
    treeData: [],
    virtualStore: new Map(),
    recents: loadRecents(),
    samplePath: null,
    lastHeadings: [],
  };

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : { ...DEFAULT_SETTINGS };
    } catch (_) {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    } catch (_) {}
  }

  function loadRecents() {
    try {
      const raw = localStorage.getItem(RECENTS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  function pushRecent(filePath) {
    if (!filePath || filePath.startsWith("local://")) return;
    state.recents = [filePath, ...state.recents.filter((p) => p !== filePath)].slice(0, 8);
    try {
      localStorage.setItem(RECENTS_KEY, JSON.stringify(state.recents));
    } catch (_) {}
    renderRecents();
  }

  function showToast(message, durationMs = 2600, actionOpt = null) {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const el = document.createElement("div");
    el.className = "toast";

    const msgSpan = document.createElement("span");
    msgSpan.textContent = message;
    el.appendChild(msgSpan);

    if (actionOpt && actionOpt.label && typeof actionOpt.onClick === "function") {
      const btn = document.createElement("button");
      btn.className = "toast-action";
      btn.textContent = actionOpt.label;
      btn.addEventListener("click", () => {
        actionOpt.onClick();
        el.remove();
      });
      el.appendChild(btn);
    }

    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.2s ease";
      setTimeout(() => el.remove(), 220);
    }, durationMs);
  }

  function basename(p) {
    if (!p) return "Untitled.md";
    const parts = p.split("/");
    return parts[parts.length - 1] || p;
  }

  function getActiveTab() {
    return state.tabs.find((t) => t.id === state.activeTabId) || null;
  }

  // --------------------------------------------------------------------------
  // Theme, Style & Preferences Synchronization
  // --------------------------------------------------------------------------
  function applySettings(reRenderMermaid = false) {
    const s = state.settings;
    const html = document.documentElement;
    const prevTheme = html.getAttribute("data-theme");
    const prevStyle = html.getAttribute("data-style");
    const themeChanged = prevTheme !== s.theme || prevStyle !== s.style;

    if (themeChanged) {
      html.classList.add("theme-switching");
    }

    html.setAttribute("data-style", s.style);
    html.setAttribute("data-theme", s.theme);
    html.setAttribute("data-font", s.fontFamily);
    html.setAttribute("data-spotlight", s.enableSpotlight ? "on" : "off");
    html.style.setProperty("--prose-size", `${s.fontSize}px`);

    if (themeChanged) {
      void html.offsetHeight;
      requestAnimationFrame(() => html.classList.remove("theme-switching"));
    }

    const articleShell = document.getElementById("article-shell");
    if (articleShell) {
      articleShell.classList.remove("width-focus", "width-comfort", "width-full");
      articleShell.classList.add(`width-${s.readingWidth}`);
    }

    const hasDoc = Boolean(getActiveTab());
    document.getElementById("telemetry-hud")?.classList.toggle("hidden", !s.showTelemetry || !hasDoc);
    document.getElementById("outline-radar")?.classList.toggle("hidden", !s.showRadar || !hasDoc || state.lastHeadings.length === 0);

    document.body.classList.toggle("zen-mode", Boolean(s.zenMode));
    document.getElementById("btn-exit-zen")?.classList.toggle("hidden", !s.zenMode);

    const styleLabel = document.getElementById("style-pill-label");
    if (styleLabel) {
      styleLabel.textContent = s.style === "cyberhud" ? "CyberHUD" : "Precision";
    }

    window.Aether.editor.setFeatureEnabled(s.enableEditor);
    window.Aether.hud.syncStyleLabels();
    window.Aether.bridge.updateWindowAppearance(s.theme);
    syncSettingsModalUI();
    saveSettings();

    if (reRenderMermaid) {
      const contentEl = document.getElementById("article-content");
      if (contentEl) window.Aether.diagrams.renderAllMermaid(contentEl);
    }
  }

  function syncSettingsModalUI() {
    const s = state.settings;
    document.querySelectorAll("#set-style button").forEach((b) =>
      b.classList.toggle("active", b.getAttribute("data-value") === s.style)
    );
    document.querySelectorAll("#set-theme button").forEach((b) =>
      b.classList.toggle("active", b.getAttribute("data-value") === s.theme)
    );
    document.querySelectorAll("#set-font button").forEach((b) =>
      b.classList.toggle("active", b.getAttribute("data-value") === s.fontFamily)
    );
    document.querySelectorAll("#set-width button").forEach((b) =>
      b.classList.toggle("active", b.getAttribute("data-value") === s.readingWidth)
    );

    const fsInput = document.getElementById("set-fontsize");
    const fsVal = document.getElementById("font-size-value");
    if (fsInput) fsInput.value = String(s.fontSize);
    if (fsVal) fsVal.textContent = `${s.fontSize}px`;

    const tEditor = document.getElementById("toggle-editor-feature");
    const tHud = document.getElementById("toggle-telemetry");
    const tRadar = document.getElementById("toggle-radar");
    const tSpot = document.getElementById("toggle-spotlight");
    if (tEditor) tEditor.checked = s.enableEditor;
    if (tHud) tHud.checked = s.showTelemetry;
    if (tRadar) tRadar.checked = s.showRadar;
    if (tSpot) tSpot.checked = s.enableSpotlight;
  }

  function toggleStyleQuick() {
    const nextStyle = state.settings.style === "precision" ? "cyberhud" : "precision";
    state.settings.style = nextStyle;
    // Smart theme pairing when toggling between paired defaults
    if (nextStyle === "cyberhud" && state.settings.theme === "obsidian") {
      state.settings.theme = "cyber";
    } else if (nextStyle === "precision" && state.settings.theme === "cyber") {
      state.settings.theme = "obsidian";
    }
    applySettings(true);
    showToast(nextStyle === "cyberhud" ? "已切換至 CyberHUD 戰術風格" : "已切換至 Precision Minimal 風格");
  }

  function cycleTheme() {
    const order = ["obsidian", "alabaster", "oled", "cyber"];
    const names = {
      obsidian: "Obsidian Glass",
      alabaster: "Alabaster Paper",
      oled: "OLED Pure Ink",
      cyber: "Night City Cyber",
    };
    const next = order[(order.indexOf(state.settings.theme) + 1) % order.length];
    state.settings.theme = next;
    applySettings(true);
    showToast(`主題：${names[next]}`);
  }

  // --------------------------------------------------------------------------
  // Tab Management & Document Rendering
  // --------------------------------------------------------------------------
  function renderTabs() {
    const strip = document.getElementById("tab-strip");
    if (!strip) return;

    strip.innerHTML = state.tabs
      .map(
        (t) => `
      <div class="doc-tab ${t.id === state.activeTabId ? "active" : ""}" data-tab-id="${t.id}" role="tab" aria-selected="${t.id === state.activeTabId}">
        ${t.dirty ? `<span class="doc-tab-dirty" title="尚未儲存"></span>` : ""}
        <span class="doc-tab-title" title="${window.Aether.renderer.escapeHtml(t.path)}">${window.Aether.renderer.escapeHtml(t.title)}</span>
        <span class="doc-tab-close" data-close-tab="${t.id}" title="關閉分頁">✕</span>
      </div>
    `
      )
      .join("");

    strip.querySelectorAll(".doc-tab").forEach((el) => {
      el.addEventListener("click", (e) => {
        const closeId = e.target.getAttribute && e.target.getAttribute("data-close-tab");
        if (closeId) {
          e.stopPropagation();
          closeTab(closeId);
          return;
        }
        switchTab(el.getAttribute("data-tab-id"));
      });
    });
  }

  function saveCurrentScroll() {
    const cur = getActiveTab();
    const vp = document.getElementById("reader-viewport");
    if (cur && vp) cur.scrollTop = vp.scrollTop;
  }

  async function renderActiveDocument(preserveScrollTop = null) {
    const tab = getActiveTab();
    const emptyEl = document.getElementById("empty-state");
    const shellEl = document.getElementById("article-shell");
    const fmEl = document.getElementById("frontmatter-card");
    const contentEl = document.getElementById("article-content");
    const vp = document.getElementById("reader-viewport");

    if (!tab) {
      emptyEl?.classList.remove("hidden");
      shellEl?.classList.add("hidden");
      state.lastHeadings = [];
      window.Aether.hud.renderOutline([], { totalUnits: 0, minutes: 1 });
      window.Aether.editor.loadContent("", false);
      window.Aether.editor.setSplitOpen(false);
      window.Aether.palette.closeFind();
      const beamFill = document.getElementById("progress-beam-fill");
      if (beamFill) beamFill.style.width = "0%";
      document.getElementById("telemetry-hud")?.classList.add("hidden");
      document.getElementById("outline-radar")?.classList.add("hidden");
      document.title = "AetherMD — Precision Markdown Reader";
      return;
    }

    emptyEl?.classList.add("hidden");
    shellEl?.classList.remove("hidden");

    const parsed = window.Aether.renderer.renderMarkdown(tab.content, tab.path);
    state.lastHeadings = parsed.headings;

    document.getElementById("telemetry-hud")?.classList.toggle("hidden", !state.settings.showTelemetry);
    document.getElementById("outline-radar")?.classList.toggle("hidden", !state.settings.showRadar || parsed.headings.length === 0);

    if (parsed.frontmatterHtml && fmEl) {
      fmEl.innerHTML = parsed.frontmatterHtml;
      fmEl.classList.remove("hidden");
    } else if (fmEl) {
      fmEl.innerHTML = "";
      fmEl.classList.add("hidden");
    }

    if (contentEl) {
      contentEl.innerHTML = parsed.html;
      attachArticleInteractions(contentEl);
      await window.Aether.diagrams.renderAllMermaid(contentEl, parsed.mermaidSources);
    }

    window.Aether.hud.renderOutline(parsed.headings, parsed.metrics);
    window.Aether.editor.loadContent(tab.content, tab.dirty);
    window.Aether.palette.refreshFind();

    if (vp) {
      vp.scrollTop = preserveScrollTop !== null ? preserveScrollTop : (tab.scrollTop || 0);
      window.Aether.hud.updateScrollTelemetry();
    }

    document.title = `${tab.title} — AetherMD`;
  }

  function attachArticleInteractions(contentEl) {
    // Code Capsule actions
    contentEl.querySelectorAll(".code-capsule").forEach((capsule) => {
      capsule.addEventListener("click", async (e) => {
        const btn = e.target.closest("[data-code-action]");
        if (!btn) return;
        const action = btn.getAttribute("data-code-action");
        if (action === "lines") {
          capsule.classList.toggle("show-lines");
          btn.classList.toggle("active");
        } else if (action === "wrap") {
          capsule.classList.toggle("wrap-lines");
          btn.classList.toggle("active");
        } else if (action === "expand") {
          const collapsed = capsule.classList.toggle("is-collapsed");
          btn.textContent = collapsed ? "展開全部程式碼 ↓" : "收合長程式碼 ↑";
        } else if (action === "copy") {
          const raw = decodeURIComponent(capsule.getAttribute("data-raw-code") || "");
          try {
            await window.Aether.bridge.copyText(raw);
            btn.textContent = "已複製 ✓";
            btn.classList.add("copied");
            setTimeout(() => {
              btn.textContent = "複製";
              btn.classList.remove("copied");
            }, 1400);
          } catch (_) {
            showToast("無法存取剪貼簿");
          }
        }
      });
    });

    // Images -> Lightbox + graceful broken image card
    contentEl.querySelectorAll("img").forEach((img) => {
      const replaceBroken = () => {
        if (!img.parentNode) return;
        const card = document.createElement("div");
        card.className = "img-broken-card";
        const alt = img.alt ? `「${img.alt}」` : "";
        card.innerHTML = `<span class="img-broken-icon">⚠</span><span>圖片無法載入 ${window.Aether.renderer.escapeHtml(alt)}</span>`;
        img.parentNode.replaceChild(card, img);
      };
      img.addEventListener("error", replaceBroken);
      if (img.complete && img.naturalWidth === 0) {
        replaceBroken();
        return;
      }
      img.addEventListener("click", () => {
        window.Aether.diagrams.openLightbox(img.src, img.alt);
      });
    });

    // Links (relative .md, anchor #, external http)
    contentEl.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", (e) => {
        const ext = a.getAttribute("data-external-url");
        if (ext) {
          e.preventDefault();
          window.Aether.bridge.openExternalUrl(ext);
          return;
        }
        const mdTarget = a.getAttribute("data-md-link");
        if (mdTarget) {
          e.preventDefault();
          const newTab = e.metaKey || e.ctrlKey;
          openFilePath(mdTarget, { newTab });
          return;
        }
        const href = a.getAttribute("href") || "";
        if (href.startsWith("#")) {
          e.preventDefault();
          const targetId = decodeURIComponent(href.slice(1));
          window.Aether.hud.scrollToHeading(targetId);
        }
      });
    });
  }

  async function switchTab(tabId) {
    if (state.activeTabId === tabId) return;
    saveCurrentScroll();
    state.activeTabId = tabId;
    renderTabs();
    renderFileTree();
    await renderActiveDocument();
  }

  let activeConfirmResolve = null;

  function confirmDirtyTabClose(tab) {
    const modal = document.getElementById("confirm-modal");
    const msg = document.getElementById("confirm-message");
    if (!modal || !msg) return Promise.resolve("discard");
    msg.textContent = `「${tab.title}」有尚未儲存的編輯變更，要在關閉前先儲存嗎？`;
    modal.classList.remove("hidden");
    return new Promise((resolve) => {
      activeConfirmResolve = (choice) => {
        activeConfirmResolve = null;
        modal.classList.add("hidden");
        resolve(choice);
      };
    });
  }

  async function closeTab(tabId, force = false) {
    const idx = state.tabs.findIndex((t) => t.id === tabId);
    if (idx === -1) return;
    const target = state.tabs[idx];

    if (target.dirty && !force) {
      const choice = await confirmDirtyTabClose(target);
      if (choice === "cancel") return;
      if (choice === "save") {
        if (!target.virtual) {
          try {
            await window.Aether.bridge.saveFile(target.path, target.content);
            target.savedContent = target.content;
            target.dirty = false;
          } catch (err) {
            showToast(`儲存失敗：${err.message || err}`);
            return;
          }
        }
      }
    }

    const currentIdx = state.tabs.findIndex((t) => t.id === tabId);
    if (currentIdx === -1) return;
    const removed = state.tabs[currentIdx];
    state.tabs.splice(currentIdx, 1);
    if (!removed.virtual) {
      window.Aether.bridge.unwatchFile(removed.path).catch(() => {});
    }
    if (state.activeTabId === tabId) {
      const next = state.tabs[Math.min(currentIdx, state.tabs.length - 1)] || null;
      state.activeTabId = next ? next.id : null;
    }
    renderTabs();
    renderFileTree();
    await renderActiveDocument();
  }

  async function openFilePath(filePath, opts = {}) {
    if (!filePath) return;

    // Virtual file in browser mode
    if (filePath.startsWith("local://") && state.virtualStore.has(filePath)) {
      const v = state.virtualStore.get(filePath);
      return openLoadedDocument(filePath, v.content, opts);
    }

    const existing = state.tabs.find((t) => t.path === filePath);
    if (existing) {
      await switchTab(existing.id);
      return;
    }

    try {
      const res = await window.Aether.bridge.readFile(filePath);
      await openLoadedDocument(res.path || filePath, res.content, opts);
      pushRecent(res.path || filePath);
      window.Aether.bridge.watchFile(res.path || filePath).catch(() => {});
    } catch (err) {
      showToast(`開啟失敗：${err.message || err}`);
    }
  }

  async function openLoadedDocument(filePath, content, opts = {}) {
    saveCurrentScroll();
    const existing = state.tabs.find((t) => t.path === filePath);
    if (existing) {
      state.activeTabId = existing.id;
      renderTabs();
      renderFileTree();
      await renderActiveDocument();
      return;
    }

    const tab = {
      id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      path: filePath,
      title: basename(filePath),
      content: content || "",
      savedContent: content || "",
      dirty: false,
      scrollTop: 0,
      virtual: filePath.startsWith("local://"),
    };

    if (opts.replaceActive && state.tabs.length && !getActiveTab()?.dirty) {
      const idx = state.tabs.findIndex((t) => t.id === state.activeTabId);
      const old = state.tabs[idx];
      if (old && !old.virtual) window.Aether.bridge.unwatchFile(old.path).catch(() => {});
      state.tabs.splice(idx, 1, tab);
    } else {
      state.tabs.push(tab);
    }

    state.activeTabId = tab.id;
    renderTabs();
    renderFileTree();
    await renderActiveDocument(0);
  }

  // --------------------------------------------------------------------------
  // Workspace File Tree & Recent Files
  // --------------------------------------------------------------------------
  async function loadDirectory(dirPath) {
    if (!dirPath) return;
    try {
      const res = await window.Aether.bridge.listDirectory(dirPath);
      state.workspaceRoot = res.root || dirPath;
      state.treeData = res.entries || [];
      const rootLabel = document.getElementById("workspace-root-label");
      if (rootLabel) rootLabel.textContent = basename(state.workspaceRoot);
      renderFileTree();
    } catch (err) {
      showToast(`讀取目錄失敗：${err.message || err}`);
    }
  }

  function renderFileTree() {
    const container = document.getElementById("file-tree");
    if (!container) return;
    const filter = (document.getElementById("sidebar-filter")?.value || "").trim().toLowerCase();
    const activePath = getActiveTab()?.path || "";

    if (!state.treeData.length) {
      container.innerHTML = `<div style="padding:10px 6px;font-size:12px;color:var(--text-muted);">尚未載入資料夾</div>`;
      return;
    }

    function buildNodes(nodes) {
      let out = "";
      for (const node of nodes) {
        if (node.isDirectory) {
          const childrenHtml = buildNodes(node.children || []);
          if (filter && !childrenHtml) continue;
          out += `
            <div class="tree-folder">
              <div class="tree-folder-row open spotlight-target" data-folder-toggle>
                <span class="tree-chevron">▶</span>
                <span class="tree-name">${window.Aether.renderer.escapeHtml(node.name)}</span>
              </div>
              <div class="tree-children">${childrenHtml}</div>
            </div>
          `;
        } else {
          if (filter && !node.name.toLowerCase().includes(filter)) continue;
          const active = node.path === activePath ? "active" : "";
          out += `
            <div class="tree-file-row ${active} spotlight-target" data-open-path="${window.Aether.renderer.escapeHtml(node.path)}">
              <span style="opacity:0.65;font-size:11px;">◇</span>
              <span class="tree-name" title="${window.Aether.renderer.escapeHtml(node.path)}">${window.Aether.renderer.escapeHtml(node.name)}</span>
            </div>
          `;
        }
      }
      return out;
    }

    container.innerHTML = buildNodes(state.treeData) || `<div style="padding:10px 6px;font-size:12px;color:var(--text-muted);">無符合檔名</div>`;

    container.querySelectorAll("[data-folder-toggle]").forEach((row) => {
      row.addEventListener("click", () => {
        row.classList.toggle("open");
        const children = row.nextElementSibling;
        if (children) children.classList.toggle("hidden");
      });
    });

    container.querySelectorAll("[data-open-path]").forEach((row) => {
      row.addEventListener("click", () => {
        openFilePath(row.getAttribute("data-open-path"));
      });
    });
  }

  function renderRecents() {
    const box = document.getElementById("recent-list");
    if (!box) return;
    if (!state.recents.length) {
      box.innerHTML = `<div style="padding:6px;font-size:11.5px;color:var(--text-muted);">尚無最近開啟記錄</div>`;
      return;
    }
    box.innerHTML = state.recents
      .map(
        (p) => `
      <div class="recent-row spotlight-target" data-recent-path="${window.Aether.renderer.escapeHtml(p)}" title="${window.Aether.renderer.escapeHtml(p)}">
        <span style="opacity:0.55;font-size:11px;">◷</span>
        <span class="tree-name">${window.Aether.renderer.escapeHtml(basename(p))}</span>
      </div>
    `
      )
      .join("");
    box.querySelectorAll("[data-recent-path]").forEach((row) => {
      row.addEventListener("click", () => openFilePath(row.getAttribute("data-recent-path")));
    });
  }

  // --------------------------------------------------------------------------
  // File Dialogs, Drag & Drop, Live Reload & Export
  // --------------------------------------------------------------------------
  async function handleOpenFileDialog() {
    const res = await window.Aether.bridge.openFileDialog();
    if (!res || res.cancelled) return;
    if (res.virtualFile) {
      state.virtualStore.set(res.virtualFile.path, res.virtualFile);
      await openLoadedDocument(res.virtualFile.path, res.virtualFile.content);
      return;
    }
    const paths = res.paths || (res.path ? [res.path] : []);
    for (const p of paths) {
      await openFilePath(p);
      if (!state.workspaceRoot) {
        await loadDirectory(window.Aether.bridge.dirname(p));
      }
    }
  }

  async function handleOpenFolderDialog() {
    const res = await window.Aether.bridge.openFolderDialog();
    if (!res || res.cancelled) return;
    if (res.virtualFolder) {
      const entries = [];
      for (const item of res.virtualFolder) {
        state.virtualStore.set(item.path, item);
        entries.push({ name: item.relPath || item.name, path: item.path, isDirectory: false });
      }
      state.workspaceRoot = "Local Folder";
      state.treeData = entries;
      const rootLabel = document.getElementById("workspace-root-label");
      if (rootLabel) rootLabel.textContent = "本機選取資料夾";
      renderFileTree();
      if (entries[0]) await openFilePath(entries[0].path);
      return;
    }
    const dir = res.path || (res.paths && res.paths[0]);
    if (dir) {
      await loadDirectory(dir);
      const firstFile = findFirstFile(state.treeData);
      if (firstFile) await openFilePath(firstFile.path);
    }
  }

  function findFirstFile(entries) {
    for (const e of entries) {
      if (!e.isDirectory) return e;
      if (e.children) {
        const found = findFirstFile(e.children);
        if (found) return found;
      }
    }
    return null;
  }

  async function handleSaveActiveEditor() {
    const tab = getActiveTab();
    if (!tab) return;
    if (tab.virtual) {
      showToast("瀏覽器本機暫存檔案無法直接寫回磁碟");
      return;
    }
    try {
      await window.Aether.bridge.saveFile(tab.path, tab.content);
      tab.savedContent = tab.content;
      tab.dirty = false;
      window.Aether.editor.setDirty(false);
      renderTabs();
      window.Aether.hud.pulseLive();
      showToast(`已儲存 ${tab.title}`);
    } catch (err) {
      showToast(`儲存失敗：${err.message || err}`);
    }
  }

  async function copyRichText() {
    const fm = document.getElementById("frontmatter-card");
    const content = document.getElementById("article-content");
    if (!content) return;
    const html = `${fm && !fm.classList.contains("hidden") ? fm.outerHTML : ""}${content.innerHTML}`;
    const text = content.innerText;
    try {
      await window.Aether.bridge.copyRichText(html, text);
      showToast("已複製格式化文字 (Rich Text)");
    } catch (err) {
      showToast("複製失敗，請確認剪貼簿權限");
    }
  }

  let cachedKatexCss = null;
  async function getExportKatexCss() {
    if (cachedKatexCss !== null) return cachedKatexCss;
    try {
      const res = await fetch("vendor/katex.min.css");
      const raw = await res.text();
      // Strip broken relative font urls for standalone single-file HTML while keeping math layout CSS
      cachedKatexCss = raw.replace(/@font-face\{[^}]*\}/g, "");
    } catch (_) {
      cachedKatexCss = "";
    }
    return cachedKatexCss;
  }

  async function inlineImagesForExport(container) {
    const imgs = Array.from(container.querySelectorAll("img"));
    for (const img of imgs) {
      const src = img.getAttribute("src") || "";
      if (!src || src.startsWith("data:") || src.startsWith("http://") || src.startsWith("https://")) continue;
      try {
        const res = await fetch(src);
        if (!res.ok) continue;
        const blob = await res.blob();
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        img.setAttribute("src", String(dataUrl));
      } catch (_) {}
    }
  }

  async function exportStandaloneHTML() {
    const tab = getActiveTab();
    if (!tab) return;
    const fm = document.getElementById("frontmatter-card");
    const content = document.getElementById("article-content");
    const theme = state.settings.theme;
    const style = state.settings.style;

    const tempWrap = document.createElement("div");
    if (fm && !fm.classList.contains("hidden")) tempWrap.appendChild(fm.cloneNode(true));
    if (content) tempWrap.appendChild(content.cloneNode(true));
    tempWrap.querySelectorAll(".code-capsule.is-collapsed").forEach((c) => c.classList.remove("is-collapsed"));
    await inlineImagesForExport(tempWrap);

    const cs = getComputedStyle(document.documentElement);
    const v = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
    const katexCss = await getExportKatexCss();

    const docHtml = `<!DOCTYPE html>
<html lang="zh-Hant" data-theme="${theme}" data-style="${style}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${window.Aether.renderer.escapeHtml(tab.title)} — AetherMD Export</title>
  <style>
    ${katexCss}
    :root {
      --bg-canvas: ${v("--bg-canvas", "#090b10")};
      --bg-card: ${v("--bg-card", "rgba(24,30,45,0.58)")};
      --bg-surface: ${v("--bg-surface", "rgba(20,25,38,0.72)")};
      --bg-code: ${v("--bg-code", "#0b0e16")};
      --border-hairline: ${v("--border-hairline", "rgba(148,163,184,0.14)")};
      --text-primary: ${v("--text-primary", "#e9eff7")};
      --text-heading: ${v("--text-heading", "#f8fafc")};
      --text-secondary: ${v("--text-secondary", "#9aa7bc")};
      --text-muted: ${v("--text-muted", "#64748b")};
      --accent: ${v("--accent", "#38bdf8")};
      --accent-soft: ${v("--accent-soft", "rgba(56,189,248,0.14)")};
      --hl-keyword: ${v("--hl-keyword", "#c084fc")};
      --hl-string: ${v("--hl-string", "#34d399")};
      --hl-number: ${v("--hl-number", "#fbbf24")};
      --hl-func: ${v("--hl-func", "#60a5fa")};
      --hl-type: ${v("--hl-type", "#38bdf8")};
      --hl-comment: ${v("--hl-comment", "#64748b")};
      --hl-attr: ${v("--hl-attr", "#f472b6")};
      --hl-operator: ${v("--hl-operator", "#94a3b8")};
    }
    body { margin: 0; padding: 48px 24px; background: var(--bg-canvas); color: var(--text-primary); font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", sans-serif; line-height: 1.8; }
    .container { max-width: 84ch; margin: 0 auto; }
    h1, h2, h3, h4, strong { color: var(--text-heading); }
    a { color: var(--accent); text-decoration: none; border-bottom: 1px solid color-mix(in srgb, var(--accent) 40%, transparent); }
    .frontmatter-card, .code-capsule, .mermaid-capsule, .table-wrap { margin: 1.4em 0; border-radius: 10px; border: 1px solid var(--border-hairline); background: var(--bg-card); overflow: hidden; }
    .frontmatter-card { padding: 20px 24px; }
    .fm-kicker, .code-lang-pill, .mermaid-label { font-family: ui-monospace, Menlo, monospace; font-size: 11px; color: var(--accent); font-weight: 700; letter-spacing: 0.06em; }
    .fm-title { margin: 6px 0; font-size: 1.9rem; }
    .fm-meta-row, .fm-tags, .fm-custom-meta { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; font-size: 12px; color: var(--text-secondary); }
    .fm-tag { padding: 2px 9px; border-radius: 99px; background: var(--accent-soft); color: var(--accent); }
    .fm-kv { padding: 2px 8px; border-radius: 5px; background: var(--bg-surface); border: 1px solid var(--border-hairline); }
    .code-capsule { background: var(--bg-code); }
    .code-capsule-header, .mermaid-capsule-header { padding: 7px 12px; background: var(--bg-surface); border-bottom: 1px solid var(--border-hairline); display: flex; justify-content: space-between; }
    pre { margin: 0; padding: 14px 16px; overflow-x: auto; font-family: ui-monospace, Menlo, monospace; font-size: 13px; line-height: 1.6; }
    code:not(pre code) { padding: 0.15em 0.4em; border-radius: 4px; background: var(--bg-surface); border: 1px solid var(--border-hairline); font-family: ui-monospace, Menlo, monospace; font-size: 0.86em; }
    .hljs-keyword, .hljs-built_in { color: var(--hl-keyword); }
    .hljs-string { color: var(--hl-string); }
    .hljs-number, .hljs-literal { color: var(--hl-number); }
    .hljs-title, .hljs-function { color: var(--hl-func); }
    .hljs-type { color: var(--hl-type); }
    .hljs-comment { color: var(--hl-comment); font-style: italic; }
    .hljs-attr, .hljs-variable { color: var(--hl-attr); }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 10px 14px; border-bottom: 1px solid var(--border-hairline); text-align: left; }
    th { background: var(--bg-surface); color: var(--text-heading); }
    blockquote, .md-alert { padding: 12px 16px; border-left: 3px solid var(--accent); background: var(--bg-card); margin: 1.2em 0; border-radius: 8px; }
    .md-alert-tip { border-left-color: #34d399; }
    .md-alert-important { border-left-color: #a78bfa; }
    .md-alert-warning { border-left-color: #fbbf24; }
    .md-alert-caution { border-left-color: #fb7185; }
    .md-alert-title { font-family: ui-monospace, Menlo, monospace; font-size: 12px; font-weight: 700; margin-bottom: 4px; }
    img { max-width: 100%; height: auto; border-radius: 8px; display: block; margin: 1.4em auto; }
    .mermaid-stage { padding: 18px; display: flex; justify-content: center; }
    .mermaid-stage svg { max-width: 100%; height: auto; }
    .katex-display { margin: 1.3em 0; padding: 14px; background: var(--bg-card); border: 1px solid var(--border-hairline); border-radius: 8px; overflow-x: auto; }
    .code-capsule-actions, .code-expand-bar, .mermaid-controls, .heading-anchor { display: none; }
  </style>
</head>
<body>
  <article class="container prose">${tempWrap.innerHTML}</article>
</body>
</html>`;

    const outName = tab.title.replace(/\.[^.]+$/, "") + ".html";
    await window.Aether.bridge.exportHTML(outName, docHtml);
    showToast(`已匯出 ${outName}`);
  }

  // --------------------------------------------------------------------------
  // Command Palette Provider & Keyboard Shortcuts
  // --------------------------------------------------------------------------
  function getCommandItems() {
    const items = [];
    const tab = getActiveTab();

    // Workspace files
    function collectFiles(nodes, prefix = "") {
      for (const n of nodes) {
        if (n.isDirectory) collectFiles(n.children || [], prefix + n.name + "/");
        else {
          items.push({
            group: "文件檔案",
            title: n.name,
            sub: prefix || "workspace",
            run: () => openFilePath(n.path),
          });
        }
      }
    }
    collectFiles(state.treeData);

    // Document headings
    for (const h of state.lastHeadings) {
      items.push({
        group: "目前文件章節",
        title: h.text,
        sub: `H${h.level}`,
        run: () => window.Aether.hud.scrollToHeading(h.id),
      });
    }

    // Core Actions
    items.push(
      {
        group: "視覺風格與主題",
        title: `切換視覺風格（目前：${state.settings.style === "cyberhud" ? "CyberHUD" : "Precision Minimal"}）`,
        sub: "Precision Minimal ⇄ CyberHUD",
        run: toggleStyleQuick,
      },
      { group: "視覺風格與主題", title: "主題：Obsidian Glass（深空曜石）", run: () => { state.settings.theme = "obsidian"; applySettings(true); } },
      { group: "視覺風格與主題", title: "主題：Alabaster Paper（暖白紙張）", run: () => { state.settings.theme = "alabaster"; applySettings(true); } },
      { group: "視覺風格與主題", title: "主題：OLED Pure Ink（純黑極客）", run: () => { state.settings.theme = "oled"; applySettings(true); } },
      { group: "視覺風格與主題", title: "主題：Night City Cyber（賽博夜城）", run: () => { state.settings.theme = "cyber"; applySettings(true); } },
      {
        group: "排版與閱讀控制",
        title: "版寬：專注 68ch",
        run: () => { state.settings.readingWidth = "focus"; applySettings(); },
      },
      {
        group: "排版與閱讀控制",
        title: "版寬：舒適 84ch",
        run: () => { state.settings.readingWidth = "comfort"; applySettings(); },
      },
      {
        group: "排版與閱讀控制",
        title: "版寬：全幅",
        run: () => { state.settings.readingWidth = "full"; applySettings(); },
      },
      {
        group: "功能與工具",
        title: state.settings.enableEditor ? "停用分割即時編輯器功能" : "啟用分割即時編輯器功能 (Split Live Editor)",
        sub: "設定開關",
        run: () => {
          state.settings.enableEditor = !state.settings.enableEditor;
          applySettings();
          showToast(state.settings.enableEditor ? "已啟用分割即時編輯器（按 ⌘E 開啟）" : "已關閉分割即時編輯器功能");
        },
      }
    );

    if (state.settings.enableEditor) {
      items.push({
        group: "功能與工具",
        title: window.Aether.editor.isSplitOpen() ? "收合分割即時編輯器" : "開啟分割即時編輯器",
        shortcut: "⌘E",
        run: () => window.Aether.editor.setSplitOpen(!window.Aether.editor.isSplitOpen()),
      });
    }

    items.push(
      { group: "檔案與輸出", title: "開啟檔案...", shortcut: "⌘O", run: handleOpenFileDialog },
      { group: "檔案與輸出", title: "開啟資料夾...", shortcut: "⇧⌘O", run: handleOpenFolderDialog },
      { group: "檔案與輸出", title: "開啟內建展示文件 (welcome.md)", run: () => state.samplePath && openFilePath(state.samplePath) },
      { group: "檔案與輸出", title: "文內搜尋", shortcut: "⌘F", run: () => window.Aether.palette.openFind() },
      { group: "檔案與輸出", title: "切換 Zen 沉浸模式", shortcut: "⌘\\", run: () => { state.settings.zenMode = !state.settings.zenMode; applySettings(); } },
      { group: "檔案與輸出", title: "打開設定面板", shortcut: "⌘,", run: openSettingsModal },
      { group: "檔案與輸出", title: "匯出 PDF / 列印", shortcut: "⌘P", run: () => tab && window.Aether.bridge.printDocument() },
      { group: "檔案與輸出", title: "匯出獨立 HTML 檔案", run: exportStandaloneHTML },
      { group: "檔案與輸出", title: "複製為格式化文字 (Rich Text)", run: copyRichText }
    );

    return items;
  }

  function openSettingsModal() {
    syncSettingsModalUI();
    document.getElementById("settings-modal")?.classList.remove("hidden");
  }

  function closeSettingsModal() {
    document.getElementById("settings-modal")?.classList.add("hidden");
  }

  function handleGlobalKeydown(e) {
    const meta = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();

    if (e.key === "Escape") {
      if (!document.getElementById("confirm-modal")?.classList.contains("hidden")) {
        activeConfirmResolve && activeConfirmResolve("cancel");
      } else if (!document.getElementById("lightbox")?.classList.contains("hidden")) {
        window.Aether.diagrams.closeLightbox();
      } else if (!document.getElementById("mermaid-modal")?.classList.contains("hidden")) {
        window.Aether.diagrams.closeMermaidFullscreen();
      } else if (window.Aether.palette.isPaletteOpen()) {
        window.Aether.palette.closePalette();
      } else if (!document.getElementById("settings-modal")?.classList.contains("hidden")) {
        closeSettingsModal();
      } else if (!document.getElementById("find-bar")?.classList.contains("hidden")) {
        window.Aether.palette.closeFind();
      } else if (state.settings.zenMode) {
        state.settings.zenMode = false;
        applySettings();
      }
      return;
    }

    if (!meta) return;

    if (key === "k") {
      e.preventDefault();
      window.Aether.palette.isPaletteOpen()
        ? window.Aether.palette.closePalette()
        : window.Aether.palette.openPalette();
    } else if (key === "f") {
      e.preventDefault();
      window.Aether.palette.openFind();
    } else if (key === "b") {
      e.preventDefault();
      document.body.classList.toggle("sidebar-collapsed");
    } else if (key === "\\") {
      e.preventDefault();
      state.settings.zenMode = !state.settings.zenMode;
      applySettings();
    } else if (key === ",") {
      e.preventDefault();
      const modal = document.getElementById("settings-modal");
      modal?.classList.contains("hidden") ? openSettingsModal() : closeSettingsModal();
    } else if (key === "e") {
      e.preventDefault();
      if (!state.settings.enableEditor) {
        showToast("分割編輯器目前未啟用，可於設定 (⌘,) 開啟");
      } else {
        window.Aether.editor.setSplitOpen(!window.Aether.editor.isSplitOpen());
      }
    } else if (key === "s") {
      if (window.Aether.editor.isSplitOpen()) {
        e.preventDefault();
        handleSaveActiveEditor();
      }
    } else if (key === "o" && e.shiftKey) {
      e.preventDefault();
      handleOpenFolderDialog();
    } else if (key === "o") {
      e.preventDefault();
      handleOpenFileDialog();
    } else if (key === "w") {
      e.preventDefault();
      if (state.activeTabId) closeTab(state.activeTabId);
    } else if (key === "p") {
      e.preventDefault();
      window.Aether.bridge.printDocument();
    } else if (key === "=" || key === "+") {
      e.preventDefault();
      state.settings.fontSize = Math.min(22, Number(state.settings.fontSize) + 0.5);
      applySettings();
    } else if (key === "-") {
      e.preventDefault();
      state.settings.fontSize = Math.max(14, Number(state.settings.fontSize) - 0.5);
      applySettings();
    } else if (key === "0") {
      e.preventDefault();
      state.settings.fontSize = 16.5;
      applySettings();
    } else if (/^[1-9]$/.test(key)) {
      const idx = Number(key) - 1;
      if (state.tabs[idx]) {
        e.preventDefault();
        switchTab(state.tabs[idx].id);
      }
    }
  }

  // --------------------------------------------------------------------------
  // Bootstrap & Wiring
  // --------------------------------------------------------------------------
  function wireUI() {
    document.getElementById("btn-sidebar")?.addEventListener("click", () => {
      document.body.classList.toggle("sidebar-collapsed");
    });
    document.getElementById("btn-style-toggle")?.addEventListener("click", toggleStyleQuick);
    document.getElementById("btn-theme-cycle")?.addEventListener("click", cycleTheme);
    document.getElementById("btn-find")?.addEventListener("click", () => window.Aether.palette.openFind());
    document.getElementById("btn-palette")?.addEventListener("click", () => window.Aether.palette.openPalette());
    document.getElementById("btn-zen")?.addEventListener("click", () => {
      state.settings.zenMode = !state.settings.zenMode;
      applySettings();
    });
    document.getElementById("btn-exit-zen")?.addEventListener("click", () => {
      state.settings.zenMode = false;
      applySettings();
    });
    document.getElementById("btn-settings")?.addEventListener("click", openSettingsModal);
    document.getElementById("settings-close")?.addEventListener("click", closeSettingsModal);
    document.getElementById("settings-modal")?.addEventListener("click", (e) => {
      if (e.target.id === "settings-modal") closeSettingsModal();
    });

    document.getElementById("confirm-cancel")?.addEventListener("click", () => activeConfirmResolve && activeConfirmResolve("cancel"));
    document.getElementById("confirm-discard")?.addEventListener("click", () => activeConfirmResolve && activeConfirmResolve("discard"));
    document.getElementById("confirm-save")?.addEventListener("click", () => activeConfirmResolve && activeConfirmResolve("save"));
    document.getElementById("confirm-modal")?.addEventListener("click", (e) => {
      if (e.target.id === "confirm-modal" && activeConfirmResolve) activeConfirmResolve("cancel");
    });

    document.getElementById("btn-open-file")?.addEventListener("click", handleOpenFileDialog);
    document.getElementById("btn-open-folder")?.addEventListener("click", handleOpenFolderDialog);
    document.getElementById("empty-open-file")?.addEventListener("click", handleOpenFileDialog);
    document.getElementById("empty-open-folder")?.addEventListener("click", handleOpenFolderDialog);
    document.getElementById("empty-open-showcase")?.addEventListener("click", () => {
      if (state.samplePath) openFilePath(state.samplePath);
    });
    document.getElementById("btn-refresh-tree")?.addEventListener("click", () => {
      if (state.workspaceRoot) loadDirectory(state.workspaceRoot);
    });
    document.getElementById("sidebar-filter")?.addEventListener("input", renderFileTree);

    // Settings controls
    document.querySelectorAll("#set-style button").forEach((b) =>
      b.addEventListener("click", () => {
        state.settings.style = b.getAttribute("data-value");
        applySettings(true);
      })
    );
    document.querySelectorAll("#set-theme button").forEach((b) =>
      b.addEventListener("click", () => {
        state.settings.theme = b.getAttribute("data-value");
        applySettings(true);
      })
    );
    document.querySelectorAll("#set-font button").forEach((b) =>
      b.addEventListener("click", () => {
        state.settings.fontFamily = b.getAttribute("data-value");
        applySettings();
      })
    );
    document.querySelectorAll("#set-width button").forEach((b) =>
      b.addEventListener("click", () => {
        state.settings.readingWidth = b.getAttribute("data-value");
        applySettings();
      })
    );
    document.getElementById("set-fontsize")?.addEventListener("input", (e) => {
      state.settings.fontSize = Number(e.target.value);
      applySettings();
    });
    document.getElementById("toggle-editor-feature")?.addEventListener("change", (e) => {
      state.settings.enableEditor = e.target.checked;
      applySettings();
    });
    document.getElementById("toggle-telemetry")?.addEventListener("change", (e) => {
      state.settings.showTelemetry = e.target.checked;
      applySettings();
    });
    document.getElementById("toggle-radar")?.addEventListener("change", (e) => {
      state.settings.showRadar = e.target.checked;
      applySettings();
    });
    document.getElementById("toggle-spotlight")?.addEventListener("change", (e) => {
      state.settings.enableSpotlight = e.target.checked;
      applySettings();
    });

    document.getElementById("set-copy-rich")?.addEventListener("click", copyRichText);
    document.getElementById("set-export-html")?.addEventListener("click", exportStandaloneHTML);
    document.getElementById("set-print-pdf")?.addEventListener("click", () => {
      closeSettingsModal();
      window.Aether.bridge.printDocument();
    });

    // Native window drag & double-click zoom
    const titlebar = document.getElementById("titlebar");
    titlebar?.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (e.target.closest("button, .doc-tab, input")) return;
      window.Aether.bridge.startWindowDrag();
    });
    titlebar?.addEventListener("dblclick", (e) => {
      if (e.target.closest("button, .doc-tab, input")) return;
      window.Aether.bridge.zoomWindow();
    });

    // Pointer Ambient Spotlight tracking
    window.addEventListener(
      "pointermove",
      (e) => {
        if (!state.settings.enableSpotlight) return;
        const target = e.target.closest(".spotlight-target");
        if (!target) return;
        const r = target.getBoundingClientRect();
        target.style.setProperty("--mx", `${e.clientX - r.left}px`);
        target.style.setProperty("--my", `${e.clientY - r.top}px`);
      },
      { passive: true }
    );

    // Web browser drag & drop support
    window.addEventListener("dragover", (e) => {
      e.preventDefault();
      document.getElementById("drop-overlay")?.classList.remove("hidden");
    });
    window.addEventListener("dragleave", (e) => {
      if (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight) {
        document.getElementById("drop-overlay")?.classList.add("hidden");
      }
    });
    window.addEventListener("drop", async (e) => {
      e.preventDefault();
      document.getElementById("drop-overlay")?.classList.add("hidden");
      const files = Array.from(e.dataTransfer?.files || []);
      for (const f of files) {
        if (/\.(md|markdown|mdown|mkd|mdx|txt)$/i.test(f.name)) {
          const content = await f.text();
          const vPath = "local://" + f.name;
          state.virtualStore.set(vPath, { path: vPath, name: f.name, content });
          await openLoadedDocument(vPath, content);
        }
      }
    });

    window.addEventListener("keydown", handleGlobalKeydown);
  }

  async function initApp() {
    wireUI();
    window.Aether.diagrams.initModals();
    window.Aether.hud.init();
    window.Aether.palette.initPalette(getCommandItems);
    window.Aether.palette.initFind();
    window.Aether.editor.init({
      onChange: async (newText) => {
        const tab = getActiveTab();
        if (!tab) return;
        tab.content = newText;
        tab.dirty = tab.content !== tab.savedContent;
        renderTabs();
        const vp = document.getElementById("reader-viewport");
        await renderActiveDocument(vp ? vp.scrollTop : 0);
      },
      onSave: handleSaveActiveEditor,
    });

    applySettings(false);
    renderRecents();

    // Bridge incoming events (Native Swift + Python SSE)
    const bridge = window.Aether.bridge;

    bridge.on("fileChanged", async (payload) => {
      if (!payload || !payload.path) return;
      const tab = state.tabs.find((t) => t.path === payload.path);
      if (!tab) return;

      if (tab.dirty) {
        showToast(`注意：${tab.title} 已被外部修改（目前有未儲存編輯）`, 6000, {
          label: "載入外部版本",
          onClick: async () => {
            tab.content = payload.content;
            tab.savedContent = payload.content;
            tab.dirty = false;
            renderTabs();
            if (state.activeTabId === tab.id) {
              const vp = document.getElementById("reader-viewport");
              await renderActiveDocument(vp ? vp.scrollTop : 0);
              window.Aether.hud.pulseLive();
            }
          },
        });
        return;
      }

      tab.content = payload.content;
      tab.savedContent = payload.content;
      if (state.activeTabId === tab.id) {
        const vp = document.getElementById("reader-viewport");
        const keepTop = vp ? vp.scrollTop : 0;
        await renderActiveDocument(keepTop);
        window.Aether.hud.pulseLive();
      }
    });

    bridge.on("openPaths", async (payload) => {
      const paths = payload?.paths || [];
      for (const p of paths) {
        if (p.isDirectory) {
          await loadDirectory(p.path);
          const first = findFirstFile(state.treeData);
          if (first) await openFilePath(first.path);
        } else {
          await openFilePath(p.path);
          await loadDirectory(bridge.dirname(p.path));
        }
      }
    });

    bridge.on("dragHover", (payload) => {
      document.getElementById("drop-overlay")?.classList.toggle("hidden", !payload?.active);
    });

    bridge.on("command", (payload) => {
      const cmd = payload?.name;
      if (cmd === "openFile") handleOpenFileDialog();
      else if (cmd === "openFolder") handleOpenFolderDialog();
      else if (cmd === "commandPalette") window.Aether.palette.openPalette();
      else if (cmd === "find") window.Aether.palette.openFind();
      else if (cmd === "toggleSidebar") document.body.classList.toggle("sidebar-collapsed");
      else if (cmd === "toggleZen") { state.settings.zenMode = !state.settings.zenMode; applySettings(); }
      else if (cmd === "openSettings") openSettingsModal();
      else if (cmd === "print") bridge.printDocument();
      else if (cmd === "exportHTML") exportStandaloneHTML();
      else if (cmd === "toggleStyle") toggleStyleQuick();
    });

    try {
      const boot = await bridge.ready();
      if (boot?.samplePath) state.samplePath = boot.samplePath;

      if (boot?.initialPaths && boot.initialPaths.length) {
        for (const item of boot.initialPaths) {
          if (item.isDirectory) {
            await loadDirectory(item.path);
            const first = findFirstFile(state.treeData);
            if (first) await openFilePath(first.path);
          } else {
            await openFilePath(item.path);
            if (!state.workspaceRoot) await loadDirectory(bridge.dirname(item.path));
          }
        }
      } else if (boot?.samplePath) {
        await loadDirectory(bridge.dirname(boot.samplePath));
        await openFilePath(boot.samplePath);
      } else {
        await renderActiveDocument();
      }
    } catch (err) {
      console.error("[Bootstrap failed]", err);
      await renderActiveDocument();
    }
  }

  document.addEventListener("DOMContentLoaded", initApp);
})();
