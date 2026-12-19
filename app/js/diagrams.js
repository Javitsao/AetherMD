(function () {
  "use strict";

  window.Aether = window.Aether || {};

  let currentSources = new Map();
  let renderSeq = 0;

  function getMermaidThemeConfig() {
    const theme = document.documentElement.getAttribute("data-theme") || "obsidian";
    const style = document.documentElement.getAttribute("data-style") || "precision";

    if (theme === "alabaster") {
      return {
        theme: "base",
        themeVariables: {
          darkMode: false,
          background: "transparent",
          primaryColor: "#eef2ff",
          primaryTextColor: "#0f172a",
          primaryBorderColor: "#1d4ed8",
          lineColor: "#475569",
          secondaryColor: "#e0f2fe",
          tertiaryColor: "#f8fafc",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'PingFang TC', sans-serif",
        },
      };
    }

    if (theme === "cyber" || style === "cyberhud") {
      return {
        theme: "dark",
        themeVariables: {
          darkMode: true,
          background: "transparent",
          primaryColor: "#0d162d",
          primaryTextColor: "#e4f1ff",
          primaryBorderColor: "#00f0ff",
          lineColor: "#00f0ff",
          secondaryColor: "#1a1130",
          tertiaryColor: "#090f1f",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'PingFang TC', sans-serif",
        },
      };
    }

    return {
      theme: "dark",
      themeVariables: {
        darkMode: true,
        background: "transparent",
        primaryColor: "#131c31",
        primaryTextColor: "#f1f5f9",
        primaryBorderColor: "#38bdf8",
        lineColor: "#7dd3fc",
        secondaryColor: "#1e293b",
        tertiaryColor: "#0f172a",
        fontFamily: "-apple-system, BlinkMacSystemFont, 'PingFang TC', sans-serif",
      },
    };
  }

  function attachPanZoom(stage, inner, onZoomLabel) {
    if (stage._aetherPanZoom) {
      stage._aetherPanZoom.setInner(inner, onZoomLabel);
      stage._aetherPanZoom.reset();
      return stage._aetherPanZoom;
    }

    let currentInner = inner;
    let currentOnZoomLabel = onZoomLabel;
    let scale = 1;
    let tx = 0;
    let ty = 0;
    let dragging = false;
    let startX = 0;
    let startY = 0;

    function apply() {
      if (currentInner) {
        currentInner.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
      }
      if (currentOnZoomLabel) currentOnZoomLabel(`${Math.round(scale * 100)}%`);
    }

    stage.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      dragging = true;
      startX = e.clientX - tx;
      startY = e.clientY - ty;
    });

    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      tx = e.clientX - startX;
      ty = e.clientY - startY;
      apply();
    });

    window.addEventListener("mouseup", () => {
      dragging = false;
    });

    stage.addEventListener(
      "wheel",
      (e) => {
        if (!e.metaKey && !e.ctrlKey) return;
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        scale = Math.min(4, Math.max(0.35, scale * factor));
        apply();
      },
      { passive: false }
    );

    const ctrl = {
      setInner: (nextInner, nextZoomLabel) => {
        currentInner = nextInner;
        currentOnZoomLabel = nextZoomLabel;
      },
      zoomIn: () => {
        scale = Math.min(4, scale * 1.2);
        apply();
      },
      zoomOut: () => {
        scale = Math.max(0.35, scale / 1.2);
        apply();
      },
      reset: () => {
        scale = 1;
        tx = 0;
        ty = 0;
        apply();
      },
    };
    stage._aetherPanZoom = ctrl;
    return ctrl;
  }

  async function downloadSvg(svgElement, filename) {
    if (!svgElement) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svgElement);
    try {
      await window.Aether.bridge.saveSVG(filename, source);
    } catch (err) {
      console.error("[SVG export failed]", err);
    }
  }

  async function renderAllMermaid(container, sourcesMap) {
    if (sourcesMap) currentSources = sourcesMap;
    if (!window.mermaid || !currentSources || currentSources.size === 0) return;

    const cfg = getMermaidThemeConfig();
    window.mermaid.initialize({
      startOnLoad: false,
      securityLevel: "loose",
      ...cfg,
    });

    const capsules = container.querySelectorAll(".mermaid-capsule[data-mermaid-id]");
    for (const capsule of capsules) {
      const id = capsule.getAttribute("data-mermaid-id");
      const code = currentSources.get(id);
      if (!code) continue;

      const stage = capsule.querySelector(".mermaid-stage");
      const inner = capsule.querySelector(".mermaid-pan-inner");
      const resetBtn = capsule.querySelector('[data-mm-action="reset"]');
      if (!stage || !inner) continue;

      const uid = `aether-mmd-${++renderSeq}`;
      try {
        const { svg } = await window.mermaid.render(uid, code);
        inner.innerHTML = svg;

        const ctrl = attachPanZoom(stage, inner, (label) => {
          if (resetBtn) resetBtn.textContent = label;
        });

        capsule.querySelectorAll("[data-mm-action]").forEach((btn) => {
          btn.disabled = false;
          btn.onclick = () => {
            const act = btn.getAttribute("data-mm-action");
            if (act === "zoom-in") ctrl.zoomIn();
            else if (act === "zoom-out") ctrl.zoomOut();
            else if (act === "reset") ctrl.reset();
            else if (act === "export") downloadSvg(inner.querySelector("svg"), `${id}.svg`);
            else if (act === "fullscreen") openMermaidFullscreen(inner.innerHTML, id);
          };
        });
      } catch (err) {
        const msg = (err && (err.message || err.str)) || String(err);
        inner.innerHTML = `<div class="mermaid-error"><div class="mermaid-error-title">⚠ Mermaid 圖表語法錯誤</div><pre>${window.Aether.renderer.escapeHtml(msg)}</pre></div>`;
        capsule.querySelectorAll("[data-mm-action]").forEach((btn) => {
          btn.disabled = true;
        });
      } finally {
        const leakedD = document.getElementById("d" + uid);
        if (leakedD && !leakedD.closest(".mermaid-capsule")) leakedD.remove();
        const leakedSvg = document.getElementById(uid);
        if (leakedSvg && !leakedSvg.closest(".mermaid-capsule")) leakedSvg.remove();
      }
    }
  }

  // Fullscreen Mermaid Modal
  let modalCtrl = null;
  let modalId = "diagram";

  function openMermaidFullscreen(svgHtml, id) {
    const modal = document.getElementById("mermaid-modal");
    const stage = document.getElementById("mermaid-modal-stage");
    const zoomLabel = document.getElementById("mm-zoom-level");
    if (!modal || !stage) return;

    modalId = id || "diagram";
    stage.innerHTML = `<div class="mermaid-pan-inner">${svgHtml}</div>`;
    const inner = stage.querySelector(".mermaid-pan-inner");
    const svg = inner.querySelector("svg");
    if (svg) {
      svg.style.maxWidth = "85vw";
      svg.style.maxHeight = "78vh";
    }
    if (zoomLabel) zoomLabel.textContent = "100%";
    modalCtrl = attachPanZoom(stage, inner, (lbl) => {
      if (zoomLabel) zoomLabel.textContent = lbl;
    });
    modal.classList.remove("hidden");
  }

  function closeMermaidFullscreen() {
    const modal = document.getElementById("mermaid-modal");
    if (modal) modal.classList.add("hidden");
  }

  // Image Lightbox
  let lbScale = 1;
  let lbTx = 0;
  let lbTy = 0;
  let lbDragging = false;
  let lbStartX = 0;
  let lbStartY = 0;

  function updateLightboxTransform() {
    const img = document.getElementById("lightbox-img");
    const lbl = document.getElementById("lb-zoom-level");
    if (img) img.style.transform = `translate(${lbTx}px, ${lbTy}px) scale(${lbScale})`;
    if (lbl) lbl.textContent = `${Math.round(lbScale * 100)}%`;
  }

  function openLightbox(src, alt) {
    const box = document.getElementById("lightbox");
    const img = document.getElementById("lightbox-img");
    const cap = document.getElementById("lightbox-caption");
    if (!box || !img) return;
    lbScale = 1;
    lbTx = 0;
    lbTy = 0;
    img.src = src;
    img.alt = alt || "";
    if (cap) cap.textContent = alt || "IMAGE PREVIEW";
    updateLightboxTransform();
    box.classList.remove("hidden");
  }

  function closeLightbox() {
    const box = document.getElementById("lightbox");
    if (box) box.classList.add("hidden");
  }

  function initModals() {
    const lbStage = document.getElementById("lightbox-stage");
    const lbImg = document.getElementById("lightbox-img");

    document.getElementById("lb-zoom-in")?.addEventListener("click", () => {
      lbScale = Math.min(5, lbScale * 1.25);
      updateLightboxTransform();
    });
    document.getElementById("lb-zoom-out")?.addEventListener("click", () => {
      lbScale = Math.max(0.3, lbScale / 1.25);
      updateLightboxTransform();
    });
    document.getElementById("lb-reset")?.addEventListener("click", () => {
      lbScale = 1;
      lbTx = 0;
      lbTy = 0;
      updateLightboxTransform();
    });
    document.getElementById("lb-close")?.addEventListener("click", closeLightbox);

    lbStage?.addEventListener("click", (e) => {
      if (e.target === lbStage) closeLightbox();
    });

    lbImg?.addEventListener("mousedown", (e) => {
      lbDragging = true;
      lbStartX = e.clientX - lbTx;
      lbStartY = e.clientY - lbTy;
    });

    window.addEventListener("mousemove", (e) => {
      if (!lbDragging) return;
      lbTx = e.clientX - lbStartX;
      lbTy = e.clientY - lbStartY;
      updateLightboxTransform();
    });

    window.addEventListener("mouseup", () => {
      lbDragging = false;
    });

    lbStage?.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        lbScale = Math.min(5, Math.max(0.3, lbScale * (e.deltaY < 0 ? 1.1 : 0.9)));
        updateLightboxTransform();
      },
      { passive: false }
    );

    // Mermaid modal controls
    document.getElementById("mm-zoom-in")?.addEventListener("click", () => modalCtrl?.zoomIn());
    document.getElementById("mm-zoom-out")?.addEventListener("click", () => modalCtrl?.zoomOut());
    document.getElementById("mm-reset")?.addEventListener("click", () => modalCtrl?.reset());
    document.getElementById("mm-export")?.addEventListener("click", () => {
      const svg = document.querySelector("#mermaid-modal-stage svg");
      downloadSvg(svg, `${modalId}.svg`);
    });
    document.getElementById("mm-close")?.addEventListener("click", closeMermaidFullscreen);
  }

  window.Aether.diagrams = {
    initModals,
    renderAllMermaid,
    openLightbox,
    closeLightbox,
    closeMermaidFullscreen,
  };
})();
