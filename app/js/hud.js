(function () {
  "use strict";

  window.Aether = window.Aether || {};

  let headingsData = [];
  let metricsData = { totalUnits: 0, minutes: 1 };
  let rafScheduled = false;

  function renderOutline(headings, metrics) {
    headingsData = headings || [];
    metricsData = metrics || { totalUnits: 0, minutes: 1 };

    const rails = document.getElementById("radar-rails");
    const list = document.getElementById("radar-list");
    const count = document.getElementById("radar-count");
    const hudWords = document.getElementById("hud-words");

    if (hudWords) {
      hudWords.textContent = `${metricsData.totalUnits.toLocaleString()} 字詞`;
    }

    if (count) count.textContent = String(headingsData.length);

    if (rails) {
      rails.innerHTML = headingsData
        .slice(0, 48)
        .map((h, i) => `<div class="radar-tick level-${Math.min(4, h.level)}" data-idx="${i}" data-target="${h.id}" title="${window.Aether.renderer.escapeHtml(h.text)}"></div>`)
        .join("");

      rails.querySelectorAll(".radar-tick").forEach((tick) => {
        tick.addEventListener("click", () => {
          const targetId = tick.getAttribute("data-target");
          if (targetId) scrollToHeading(targetId);
        });
      });
    }

    if (list) {
      if (!headingsData.length) {
        list.innerHTML = `<div style="padding:10px;font-size:12px;color:var(--text-muted);">此文件沒有階層標題</div>`;
      } else {
        list.innerHTML = headingsData
          .map(
            (h, i) =>
              `<a class="radar-item level-${Math.min(4, h.level)}" data-idx="${i}" href="#${h.id}">${window.Aether.renderer.escapeHtml(h.text)}</a>`
          )
          .join("");
      }

      list.querySelectorAll(".radar-item").forEach((item) => {
        item.addEventListener("click", (e) => {
          e.preventDefault();
          const href = item.getAttribute("href");
          const targetId = href ? href.slice(1) : "";
          scrollToHeading(targetId);
        });
      });
    }

    updateScrollTelemetry();
  }

  function getViewportOffsetTop(el, viewport) {
    return el.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
  }

  function scrollToHeading(id) {
    const viewport = document.getElementById("reader-viewport");
    const target = document.getElementById(id);
    if (!viewport || !target) return;
    const top = getViewportOffsetTop(target, viewport) - 24;
    viewport.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  function updateScrollTelemetry() {
    const viewport = document.getElementById("reader-viewport");
    const beamFill = document.getElementById("progress-beam-fill");
    const hudProgress = document.getElementById("hud-progress");
    const hudEta = document.getElementById("hud-eta");
    const hudSection = document.getElementById("hud-section");
    const style = document.documentElement.getAttribute("data-style") || "precision";

    if (!viewport) return;

    const maxScroll = Math.max(1, viewport.scrollHeight - viewport.clientHeight);
    const ratio = viewport.scrollHeight <= viewport.clientHeight ? 1 : Math.min(1, Math.max(0, viewport.scrollTop / maxScroll));
    const pct = Math.round(ratio * 100);

    if (beamFill) beamFill.style.width = `${pct}%`;
    if (hudProgress) hudProgress.textContent = `${pct}%`;

    if (hudEta) {
      const rem = ratio >= 0.99 ? 0 : Math.max(1, Math.ceil((metricsData.minutes || 1) * (1 - ratio)));
      hudEta.textContent = rem === 0 ? "已讀完" : `剩 ${rem} min`;
    }

    let activeIndex = -1;
    const threshold = viewport.scrollTop + 96;
    for (let i = 0; i < headingsData.length; i++) {
      const el = document.getElementById(headingsData[i].id);
      if (!el) continue;
      const top = getViewportOffsetTop(el, viewport);
      if (top <= threshold) {
        activeIndex = i;
      } else {
        break;
      }
    }

    if (hudSection) {
      const secText = activeIndex >= 0 ? headingsData[activeIndex].text : "文件頂部";
      hudSection.textContent = style === "cyberhud" ? `[SEC // ${secText}]` : secText;
    }

    document.querySelectorAll(".radar-tick").forEach((el, i) => {
      el.classList.toggle("active", i === activeIndex);
    });
    document.querySelectorAll(".radar-item").forEach((el, i) => {
      el.classList.toggle("active", i === activeIndex);
    });
  }

  function onScroll() {
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      updateScrollTelemetry();
    });
  }

  function syncStyleLabels() {
    const style = document.documentElement.getAttribute("data-style") || "precision";
    const liveLabel = document.getElementById("live-status-text");
    if (liveLabel) {
      liveLabel.textContent = style === "cyberhud" ? "[SYS::LIVE]" : "LIVE";
    }
    updateScrollTelemetry();
  }

  function pulseLive() {
    const pill = document.getElementById("live-status-pill");
    if (!pill) return;
    pill.classList.remove("is-pulsing");
    void pill.offsetWidth;
    pill.classList.add("is-pulsing");
  }

  function init() {
    const viewport = document.getElementById("reader-viewport");
    viewport?.addEventListener("scroll", onScroll, { passive: true });
    syncStyleLabels();
  }

  window.Aether.hud = {
    init,
    renderOutline,
    scrollToHeading,
    updateScrollTelemetry,
    syncStyleLabels,
    pulseLive,
  };
})();
