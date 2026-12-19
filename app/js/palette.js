(function () {
  "use strict";

  window.Aether = window.Aether || {};

  // --------------------------------------------------------------------------
  // 1. Command Palette (⌘K)
  // --------------------------------------------------------------------------
  let paletteOpen = false;
  let selectedIdx = 0;
  let currentItems = [];
  let commandProvider = () => [];

  function fuzzyScore(query, text) {
    if (!query) return 1;
    const q = query.toLowerCase();
    const t = text.toLowerCase();
    if (t.includes(q)) return 100 - t.indexOf(q);
    let qi = 0;
    let score = 0;
    for (let i = 0; i < t.length && qi < q.length; i++) {
      if (t[i] === q[qi]) {
        score += 2;
        qi++;
      }
    }
    return qi === q.length ? score : 0;
  }

  function openPalette() {
    const modal = document.getElementById("cmd-palette");
    const input = document.getElementById("palette-input");
    if (!modal || !input) return;
    paletteOpen = true;
    modal.classList.remove("hidden");
    input.value = "";
    selectedIdx = 0;
    renderPaletteResults("");
    setTimeout(() => input.focus(), 10);
  }

  function closePalette() {
    const modal = document.getElementById("cmd-palette");
    if (!modal) return;
    paletteOpen = false;
    modal.classList.add("hidden");
  }

  function renderPaletteResults(query) {
    const box = document.getElementById("palette-results");
    if (!box) return;

    const all = commandProvider();
    const scored = all
      .map((item) => ({
        item,
        score: fuzzyScore(query, `${item.title} ${item.sub || ""} ${item.group}`),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 32);

    currentItems = scored.map((x) => x.item);
    if (selectedIdx >= currentItems.length) selectedIdx = 0;

    if (!currentItems.length) {
      box.innerHTML = `<div style="padding:20px;text-align:center;color:var(--text-muted);font-size:13px;">找不到符合「${window.Aether.renderer.escapeHtml(query)}」的項目</div>`;
      return;
    }

    let html = "";
    let lastGroup = "";
    currentItems.forEach((item, idx) => {
      if (item.group !== lastGroup) {
        lastGroup = item.group;
        html += `<div class="palette-group-title">${window.Aether.renderer.escapeHtml(lastGroup)}</div>`;
      }
      html += `
        <div class="palette-item ${idx === selectedIdx ? "selected" : ""}" data-pidx="${idx}">
          <div>
            <span>${window.Aether.renderer.escapeHtml(item.title)}</span>
            ${item.sub ? `<span class="palette-item-sub">${window.Aether.renderer.escapeHtml(item.sub)}</span>` : ""}
          </div>
          ${item.shortcut ? `<kbd>${window.Aether.renderer.escapeHtml(item.shortcut)}</kbd>` : ""}
        </div>
      `;
    });

    box.innerHTML = html;
    box.querySelectorAll(".palette-item").forEach((el) => {
      el.addEventListener("click", () => {
        const idx = Number(el.getAttribute("data-pidx"));
        executePaletteItem(idx);
      });
    });
  }

  function executePaletteItem(idx) {
    const item = currentItems[idx];
    if (!item) return;
    closePalette();
    if (typeof item.run === "function") item.run();
  }

  function initPalette(provider) {
    commandProvider = provider;
    const modal = document.getElementById("cmd-palette");
    const input = document.getElementById("palette-input");

    modal?.addEventListener("click", (e) => {
      if (e.target === modal) closePalette();
    });

    input?.addEventListener("input", (e) => {
      selectedIdx = 0;
      renderPaletteResults(e.target.value);
    });

    input?.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (currentItems.length) {
          selectedIdx = (selectedIdx + 1) % currentItems.length;
          updateSelectionUI();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (currentItems.length) {
          selectedIdx = (selectedIdx - 1 + currentItems.length) % currentItems.length;
          updateSelectionUI();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        executePaletteItem(selectedIdx);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closePalette();
      }
    });
  }

  function updateSelectionUI() {
    const box = document.getElementById("palette-results");
    if (!box) return;
    const els = box.querySelectorAll(".palette-item");
    els.forEach((el, i) => {
      const sel = i === selectedIdx;
      el.classList.toggle("selected", sel);
      if (sel) el.scrollIntoView({ block: "nearest" });
    });
  }

  // --------------------------------------------------------------------------
  // 2. In-Document Find Bar (⌘F)
  // --------------------------------------------------------------------------
  let findMarks = [];
  let findIdx = -1;

  function clearFindHighlights() {
    const content = document.getElementById("article-content");
    if (!content) return;
    content.querySelectorAll("mark.aether-find-mark").forEach((mark) => {
      const parent = mark.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(mark.textContent), mark);
      parent.normalize();
    });
    findMarks = [];
    findIdx = -1;
    updateFindCounter();
  }

  function updateFindCounter() {
    const counter = document.getElementById("find-counter");
    if (!counter) return;
    if (!findMarks.length) {
      counter.textContent = "0 / 0";
    } else {
      counter.textContent = `${findIdx + 1} / ${findMarks.length}`;
    }
  }

  function performFind(query, shouldScroll = true) {
    clearFindHighlights();
    const q = (query || "").trim();
    if (!q) return;

    const root = document.getElementById("article-content");
    if (!root) return;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        const p = node.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest(".mermaid-capsule, .katex, script, style, .heading-anchor")) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    const textNodes = [];
    let cur;
    while ((cur = walker.nextNode())) {
      textNodes.push(cur);
    }

    const qLower = q.toLowerCase();
    for (const node of textNodes) {
      const text = node.nodeValue;
      const lower = text.toLowerCase();
      let start = 0;
      let matchIdx = lower.indexOf(qLower, start);
      if (matchIdx === -1) continue;

      const frag = document.createDocumentFragment();
      while (matchIdx !== -1) {
        if (matchIdx > start) {
          frag.appendChild(document.createTextNode(text.slice(start, matchIdx)));
        }
        const mark = document.createElement("mark");
        mark.className = "aether-find-mark";
        mark.textContent = text.slice(matchIdx, matchIdx + q.length);
        frag.appendChild(mark);
        findMarks.push(mark);

        start = matchIdx + q.length;
        matchIdx = lower.indexOf(qLower, start);
      }
      if (start < text.length) {
        frag.appendChild(document.createTextNode(text.slice(start)));
      }
      node.parentNode.replaceChild(frag, node);
    }

    if (findMarks.length > 0) {
      if (shouldScroll) {
        jumpFind(0);
      } else {
        findIdx = 0;
        findMarks[0].classList.add("active");
        updateFindCounter();
      }
    } else {
      updateFindCounter();
    }
  }

  function jumpFind(idx) {
    if (!findMarks.length) return;
    findMarks.forEach((m) => m.classList.remove("active"));
    findIdx = (idx + findMarks.length) % findMarks.length;
    const active = findMarks[findIdx];
    active.classList.add("active");

    const vp = document.getElementById("reader-viewport");
    if (vp) {
      const relTop = active.getBoundingClientRect().top - vp.getBoundingClientRect().top + vp.scrollTop;
      vp.scrollTo({ top: Math.max(0, relTop - vp.clientHeight * 0.35), behavior: "smooth" });
    }
    updateFindCounter();
  }

  function refreshFind() {
    const bar = document.getElementById("find-bar");
    const input = document.getElementById("find-input");
    if (!bar || bar.classList.contains("hidden") || !input) return;
    performFind(input.value, false);
  }

  function openFind() {
    const bar = document.getElementById("find-bar");
    const input = document.getElementById("find-input");
    if (!bar || !input) return;
    bar.classList.remove("hidden");
    input.focus();
    input.select();
    if (input.value) performFind(input.value);
  }

  function closeFind() {
    const bar = document.getElementById("find-bar");
    if (!bar) return;
    bar.classList.add("hidden");
    clearFindHighlights();
  }

  function initFind() {
    const input = document.getElementById("find-input");
    input?.addEventListener("input", (e) => performFind(e.target.value));
    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        jumpFind(e.shiftKey ? findIdx - 1 : findIdx + 1);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeFind();
      }
    });

    document.getElementById("find-next")?.addEventListener("click", () => jumpFind(findIdx + 1));
    document.getElementById("find-prev")?.addEventListener("click", () => jumpFind(findIdx - 1));
    document.getElementById("find-close")?.addEventListener("click", closeFind);
  }

  window.Aether.palette = {
    initPalette,
    openPalette,
    closePalette,
    isPaletteOpen: () => paletteOpen,
    initFind,
    openFind,
    closeFind,
    refreshFind,
    clearFindHighlights,
  };
})();
