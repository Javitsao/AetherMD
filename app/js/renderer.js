(function () {
  "use strict";

  window.Aether = window.Aether || {};

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseFrontmatter(markdown) {
    const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    if (!match) {
      return { meta: null, body: markdown };
    }
    const rawYaml = match[1];
    const body = markdown.slice(match[0].length);
    const meta = {};
    const lines = rawYaml.split(/\r?\n/);
    let currentListKey = null;

    for (const line of lines) {
      if (!line.trim() || line.trim().startsWith("#")) continue;

      const listMatch = line.match(/^\s*-\s+(.+)$/);
      if (listMatch && currentListKey) {
        if (!Array.isArray(meta[currentListKey])) meta[currentListKey] = [];
        meta[currentListKey].push(listMatch[1].trim().replace(/^["']|["']$/g, ""));
        continue;
      }

      const kvMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (kvMatch) {
        const key = kvMatch[1].trim();
        let val = kvMatch[2].trim();
        currentListKey = null;

        if (val === "") {
          meta[key] = [];
          currentListKey = key;
        } else if (val.startsWith("[") && val.endsWith("]")) {
          meta[key] = val
            .slice(1, -1)
            .split(",")
            .map((s) => s.trim().replace(/^["']|["']$/g, ""))
            .filter(Boolean);
        } else {
          meta[key] = val.replace(/^["']|["']$/g, "");
        }
      }
    }

    return {
      meta: Object.keys(meta).length ? meta : null,
      body,
    };
  }

  function preprocessFootnotes(text) {
    const definitions = new Map();
    const lines = text.split(/\r?\n/);
    const keptLines = [];
    let inFence = false;
    let fenceChar = "";

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
      if (fenceMatch) {
        const ch = fenceMatch[1][0];
        if (!inFence) {
          inFence = true;
          fenceChar = ch;
        } else if (ch === fenceChar) {
          inFence = false;
        }
      }

      if (!inFence) {
        const defMatch = line.match(/^\[\^([^\]]+)\]:\s*(.*)$/);
        if (defMatch) {
          const id = defMatch[1].trim();
          let body = defMatch[2];
          while (i + 1 < lines.length && /^(?: {2,}|\t)/.test(lines[i + 1])) {
            i++;
            body += " " + lines[i].trim();
          }
          definitions.set(id, body.trim());
          continue;
        }
      }
      keptLines.push(line);
    }

    if (definitions.size === 0) {
      return { text, footnotesHtml: "" };
    }

    const order = [];
    const seen = new Map();
    const outLines = [];
    inFence = false;

    for (const line of keptLines) {
      const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
      if (fenceMatch) {
        const ch = fenceMatch[1][0];
        if (!inFence) {
          inFence = true;
          fenceChar = ch;
        } else if (ch === fenceChar) {
          inFence = false;
        }
      }
      if (inFence) {
        outLines.push(line);
        continue;
      }

      // Protect inline code spans while substituting [^id]
      const replaced = line.replace(/(`[^`]+`)|\[\^([^\]]+)\]/g, (full, codeSpan, fnId) => {
        if (codeSpan) return codeSpan;
        if (!definitions.has(fnId)) return full;
        if (!seen.has(fnId)) {
          order.push(fnId);
          seen.set(fnId, order.length);
        }
        const num = seen.get(fnId);
        const safeId = encodeURIComponent(fnId);
        return `<a href="#fn-${safeId}" id="fnref-${safeId}" class="footnote-ref">[${num}]</a>`;
      });
      outLines.push(replaced);
    }

    let footnotesHtml = "";
    if (order.length > 0) {
      const items = order
        .map((id, idx) => {
          const safeId = encodeURIComponent(id);
          const raw = definitions.get(id) || "";
          const rendered = window.marked ? window.marked.parseInline(raw) : escapeHtml(raw);
          return `<li id="fn-${safeId}">${rendered} <a href="#fnref-${safeId}" class="footnote-backref" title="回到內文">↩</a></li>`;
        })
        .join("");
      footnotesHtml = `<section class="footnotes"><h4>註腳 Footnotes</h4><ol>${items}</ol></section>`;
    }

    return { text: outLines.join("\n"), footnotesHtml };
  }

  function protectCodeAndMath(text) {
    const codeProtections = [];
    const mathBlocks = new Map();
    let mathCounter = 0;

    // 1. Temporarily mask fenced code blocks and inline code so $ inside code is untouched
    let masked = text.replace(/(^|\r?\n)(`{3,}|~{3,})[^\n]*\r?\n(?:[\s\S]*?\r?\n)?\2(?=\r?\n|$)/g, (m) => {
      const key = `@@AETHER_CODE_BLOCK_${codeProtections.length}@@`;
      codeProtections.push(m);
      return key;
    });

    masked = masked.replace(/(`+)([^\n`]|[^`][\s\S]*?)\1/g, (m) => {
      const key = `@@AETHER_INLINE_CODE_${codeProtections.length}@@`;
      codeProtections.push(m);
      return key;
    });

    function renderKatexSafe(expr, displayMode) {
      const key = `@@AETHER_MATH_${mathCounter++}@@`;
      let html = "";
      if (window.katex) {
        try {
          html = window.katex.renderToString(expr.trim(), {
            displayMode,
            throwOnError: false,
            strict: false,
            trust: false,
          });
        } catch (err) {
          html = `<code>${escapeHtml(expr)}</code>`;
        }
      } else {
        html = `<code>${escapeHtml(expr)}</code>`;
      }
      mathBlocks.set(key, html);
      return key;
    }

    // 2. Display math $$...$$
    masked = masked.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => renderKatexSafe(expr, true));

    // 3. Inline math $...$ (skip escaped \$, require non-whitespace edges, avoid currency like $100 .. $250 or $100)
    masked = masked.replace(/(^|[^\\])\$(?!\s)((?:\\.|[^$\n])+?)\$/g, (full, prefix, expr, offset, src) => {
      const afterChar = src[offset + full.length] || "";
      if (/\d/.test(afterChar)) return full;
      if (/\s$/.test(expr)) return full;
      if (/^\d[\d,.\s]*(?:[^\w\\=+\-*/^_{}()<>|]|$)/.test(expr)) return full;
      return prefix + renderKatexSafe(expr, false);
    });

    // 4. Restore protected code blocks / inline code
    masked = masked.replace(/@@AETHER_(?:CODE_BLOCK|INLINE_CODE)_(\d+)@@/g, (_, idx) => {
      return codeProtections[Number(idx)];
    });

    return { masked, mathBlocks };
  }

  function restoreMath(html, mathBlocks) {
    return html.replace(/@@AETHER_MATH_(\d+)@@/g, (key) => mathBlocks.get(key) || key);
  }

  const ALERT_META = {
    NOTE: { cls: "note", label: "NOTE", icon: "ⓘ" },
    TIP: { cls: "tip", label: "TIP", icon: "✦" },
    IMPORTANT: { cls: "important", label: "IMPORTANT", icon: "◈" },
    WARNING: { cls: "warning", label: "WARNING", icon: "⚠" },
    CAUTION: { cls: "caution", label: "CAUTION", icon: "⛨" },
  };

  function slugify(text, used) {
    const plain = text
      .replace(/<[^>]+>/g, "")
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-") || "section";
    let candidate = plain;
    let n = 2;
    while (used.has(candidate)) {
      candidate = `${plain}-${n++}`;
    }
    used.add(candidate);
    return candidate;
  }

  function computeMetrics(rawBody) {
    const cleaned = rawBody
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`[^`]+`/g, " ")
      .replace(/[#>*_\-\[\]()!`]/g, " ");
    const cjkMatches = cleaned.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g) || [];
    const latinWords = cleaned
      .replace(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const cjkCount = cjkMatches.length;
    const latinCount = latinWords.length;
    const totalUnits = cjkCount + latinCount;
    const minutes = Math.max(1, Math.ceil(totalUnits / 260));
    return { cjkCount, latinCount, totalUnits, minutes };
  }

  function buildFrontmatterCardHtml(meta, metrics) {
    if (!meta) return "";
    const title = meta.title ? escapeHtml(meta.title) : "";
    const subtitle = meta.subtitle ? escapeHtml(meta.subtitle) : "";
    const author = meta.author ? escapeHtml(meta.author) : "";
    const date = meta.date ? escapeHtml(meta.date) : "";
    const version = meta.version ? escapeHtml(meta.version) : "";
    const tags = Array.isArray(meta.tags) ? meta.tags : meta.tags ? [meta.tags] : [];

    const metaBits = [];
    if (author) metaBits.push(`<span class="fm-meta-item">✎ ${author}</span>`);
    if (date) metaBits.push(`<span class="fm-meta-item">◷ ${date}</span>`);
    if (version) metaBits.push(`<span class="fm-meta-item">◈ ${version}</span>`);
    metaBits.push(`<span class="fm-meta-item">◴ 約 ${metrics.minutes} 分鐘閱讀 · ${metrics.totalUnits.toLocaleString()} 字詞</span>`);

    const tagsHtml = tags.length
      ? `<div class="fm-tags">${tags.map((t) => `<span class="fm-tag">#${escapeHtml(t)}</span>`).join("")}</div>`
      : "";

    const knownKeys = new Set(["title", "subtitle", "author", "date", "version", "tags"]);
    const extraEntries = Object.entries(meta).filter(([k]) => !knownKeys.has(k));
    const extraHtml = extraEntries.length
      ? `<div class="fm-custom-meta">${extraEntries
          .map(([k, v]) => {
            const valStr = Array.isArray(v) ? v.join(", ") : String(v);
            return `<span class="fm-kv"><span class="fm-kv-key">${escapeHtml(k)}</span><span class="fm-kv-val">${escapeHtml(valStr)}</span></span>`;
          })
          .join("")}</div>`
      : "";

    return `
      <div class="fm-kicker"><span>DOCUMENT TELEMETRY // METADATA</span></div>
      ${title ? `<h1 class="fm-title">${title}</h1>` : ""}
      ${subtitle ? `<p class="fm-subtitle">${subtitle}</p>` : ""}
      <div class="fm-meta-row">${metaBits.join("")}</div>
      ${extraHtml}
      ${tagsHtml}
    `;
  }

  function renderCodeCapsule(code, langRaw, mermaidSources) {
    const lang = (langRaw || "text").trim().toLowerCase().split(/\s+/)[0] || "text";

    if (lang === "mermaid") {
      const id = `mmd-${mermaidSources.size}`;
      mermaidSources.set(id, code);
      return `
        <div class="mermaid-capsule hud-frame" data-mermaid-id="${id}">
          <div class="mermaid-capsule-header">
            <span class="mermaid-label">MERMAID DIAGRAM // INTERACTIVE</span>
            <div class="mermaid-controls">
              <button class="code-action-btn" data-mm-action="zoom-out" title="縮小">－</button>
              <button class="code-action-btn" data-mm-action="reset" title="重置視角">100%</button>
              <button class="code-action-btn" data-mm-action="zoom-in" title="放大">＋</button>
              <button class="code-action-btn" data-mm-action="fullscreen" title="全螢幕檢視">全螢幕</button>
              <button class="code-action-btn" data-mm-action="export" title="匯出 SVG">SVG ↓</button>
            </div>
          </div>
          <div class="mermaid-stage">
            <div class="mermaid-pan-inner"></div>
          </div>
        </div>
      `;
    }

    const trimmed = code.replace(/\n$/, "");
    const lines = trimmed.split("\n");
    const lineCount = lines.length;
    const isLong = lineCount > 35;

    let highlighted = "";
    if (window.hljs) {
      try {
        if (lang !== "text" && window.hljs.getLanguage(lang)) {
          highlighted = window.hljs.highlight(trimmed, { language: lang, ignoreIllegals: true }).value;
        } else {
          highlighted = window.hljs.highlightAuto(trimmed).value;
        }
      } catch (_) {
        highlighted = escapeHtml(trimmed);
      }
    } else {
      highlighted = escapeHtml(trimmed);
    }

    const wrappedLines = highlighted
      .split("\n")
      .map((l) => `<span class="code-line">${l || " "}</span>`)
      .join("\n");

    const encodedRaw = encodeURIComponent(trimmed);

    return `
      <div class="code-capsule hud-frame show-lines ${isLong ? "is-collapsed" : ""}" data-raw-code="${encodedRaw}">
        <div class="code-capsule-header">
          <div class="code-capsule-meta">
            <span class="code-lang-pill">${escapeHtml(lang)}</span>
            <span class="code-line-count">${lineCount} lines</span>
          </div>
          <div class="code-capsule-actions">
            <button class="code-action-btn active" data-code-action="lines" title="切換行號">行號</button>
            <button class="code-action-btn" data-code-action="wrap" title="切換自動換行">換行</button>
            <button class="code-action-btn" data-code-action="copy" title="複製程式碼">複製</button>
          </div>
        </div>
        <div class="code-capsule-body">
          <pre><code class="language-${escapeHtml(lang)}">${wrappedLines}</code></pre>
        </div>
        ${
          isLong
            ? `<div class="code-expand-bar"><button class="code-expand-btn" data-code-action="expand">展開全部 ${lineCount} 行程式碼 ↓</button></div>`
            : ""
        }
      </div>
    `;
  }

  function renderMarkdown(rawMarkdown, filePath) {
    const { meta, body } = parseFrontmatter(rawMarkdown);
    const metrics = computeMetrics(body);
    const { text: withoutFootnotes, footnotesHtml } = preprocessFootnotes(body);
    const { masked, mathBlocks } = protectCodeAndMath(withoutFootnotes);

    const usedSlugs = new Set();
    const headings = [];
    const mermaidSources = new Map();
    const bridge = window.Aether.bridge;

    const renderer = new window.marked.Renderer();

    renderer.heading = function (text, level) {
      const cleanText = text.replace(/<[^>]+>/g, "").trim();
      const id = slugify(cleanText, usedSlugs);
      headings.push({ id, level, text: cleanText });
      return `<h${level} id="${id}">${text}<a class="heading-anchor" href="#${id}" aria-label="複製章節連結">#</a></h${level}>\n`;
    };

    renderer.code = function (code, infostring) {
      return renderCodeCapsule(code, infostring, mermaidSources);
    };

    renderer.blockquote = function (quote) {
      const alertMatch = quote.match(/^\s*<p>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(?:<br\s*\/?>|\n)?([\s\S]*)/i);
      if (alertMatch) {
        const key = alertMatch[1].toUpperCase();
        const info = ALERT_META[key] || ALERT_META.NOTE;
        let rest = alertMatch[2];
        if (!rest.startsWith("<p>")) rest = "<p>" + rest;
        return `
          <div class="md-alert md-alert-${info.cls}">
            <div class="md-alert-title"><span>${info.icon}</span><span>${info.label}</span></div>
            <div class="md-alert-body">${rest}</div>
          </div>
        `;
      }
      return `<blockquote>\n${quote}</blockquote>\n`;
    };

    renderer.table = function (header, bodyHtml) {
      return `<div class="table-wrap"><table>\n<thead>\n${header}</thead>\n<tbody>\n${bodyHtml}</tbody>\n</table></div>\n`;
    };

    renderer.image = function (href, title, alt) {
      const resolved = bridge.resolveAssetUrl(filePath, href);
      const safeAlt = escapeHtml(alt || "");
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
      return `<img src="${escapeHtml(resolved)}" alt="${safeAlt}"${titleAttr} />`;
    };

    renderer.link = function (href, title, text) {
      const rawHref = (href || "").trim();
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
      if (rawHref.startsWith("#")) {
        return `<a href="${escapeHtml(rawHref)}"${titleAttr}>${text}</a>`;
      }
      if (/^https?:\/\//i.test(rawHref) || /^mailto:/i.test(rawHref)) {
        return `<a href="${escapeHtml(rawHref)}" data-external-url="${escapeHtml(rawHref)}"${titleAttr}>${text}</a>`;
      }
      const cleanRel = rawHref.split("#")[0];
      if (/\.(md|markdown|mdown|mkd|mdx|txt)$/i.test(cleanRel)) {
        const absTarget = bridge.resolveRelativePath(filePath, rawHref);
        return `<a href="${escapeHtml(rawHref)}" data-md-link="${escapeHtml(absTarget)}"${titleAttr}>${text}</a>`;
      }
      return `<a href="${escapeHtml(rawHref)}"${titleAttr}>${text}</a>`;
    };

    let rawHtml = window.marked.parse(masked, {
      renderer,
      gfm: true,
      breaks: false,
    });

    if (footnotesHtml) {
      rawHtml += footnotesHtml;
    }

    // Sanitize HTML cleanly before restoring trusted local KaTeX output
    const cleanHtml = window.DOMPurify
      ? window.DOMPurify.sanitize(rawHtml, {
          ADD_TAGS: ["input"],
          ADD_ATTR: ["type", "checked", "disabled", "data-mermaid-id", "data-raw-code", "data-code-action", "data-mm-action", "data-external-url", "data-md-link"],
          ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|aether):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
        })
      : rawHtml;

    const finalHtml = restoreMath(cleanHtml, mathBlocks);
    const frontmatterHtml = buildFrontmatterCardHtml(meta, metrics);

    return {
      frontmatterHtml,
      html: finalHtml,
      headings,
      mermaidSources,
      metrics,
      title: (meta && meta.title) || (headings[0] && headings[0].text) || null,
    };
  }

  window.Aether.renderer = {
    renderMarkdown,
    escapeHtml,
  };
})();
