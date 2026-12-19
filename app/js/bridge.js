(function () {
  "use strict";

  window.Aether = window.Aether || {};

  const isNative = Boolean(
    window.webkit &&
    window.webkit.messageHandlers &&
    window.webkit.messageHandlers.aether
  );

  if (isNative) {
    document.documentElement.classList.add("native-app");
  }

  const listeners = {
    fileChanged: new Set(),
    openPaths: new Set(),
    command: new Set(),
    dragHover: new Set(),
  };

  function emit(type, payload) {
    const set = listeners[type];
    if (!set) return;
    set.forEach((fn) => {
      try { fn(payload); } catch (err) { console.error("[Bridge event error]", err); }
    });
  }

  window.Aether.nativeEvent = function (type, payload) {
    emit(type, payload);
  };

  function dirname(filePath) {
    if (!filePath) return "";
    const idx = filePath.lastIndexOf("/");
    return idx <= 0 ? "/" : filePath.slice(0, idx);
  }

  function normalizePath(p) {
    const isAbs = p.startsWith("/");
    const parts = p.split("/");
    const stack = [];
    for (const part of parts) {
      if (!part || part === ".") continue;
      if (part === "..") {
        if (stack.length > 0 && stack[stack.length - 1] !== "..") {
          stack.pop();
        } else if (!isAbs) {
          stack.push("..");
        }
      } else {
        stack.push(part);
      }
    }
    return (isAbs ? "/" : "") + stack.join("/");
  }

  function resolveRelativePath(baseFilePath, rel) {
    if (!rel) return rel;
    if (/^(https?:|data:|blob:|mailto:|#)/i.test(rel)) return rel;
    let clean = rel.split("#")[0].split("?")[0];
    try { clean = decodeURIComponent(clean); } catch (_) {}
    if (clean.startsWith("/")) return normalizePath(clean);
    const dir = dirname(baseFilePath);
    return normalizePath(dir + "/" + clean);
  }

  function resolveAssetUrl(baseFilePath, rel) {
    if (!rel) return "";
    if (/^(https?:|data:|blob:|aether:)/i.test(rel)) return rel;
    const abs = resolveRelativePath(baseFilePath, rel);
    if (isNative) {
      return "aether://app/local-asset?path=" + encodeURIComponent(abs);
    }
    return "/api/local-asset?path=" + encodeURIComponent(abs);
  }

  async function invokeNative(action, payload) {
    const res = await window.webkit.messageHandlers.aether.postMessage({
      action,
      ...(payload || {}),
    });
    if (res && res.error) {
      throw new Error(res.error);
    }
    return res;
  }

  let sseSource = null;
  function ensureWebSSE() {
    if (isNative || sseSource) return;
    sseSource = new EventSource("/api/events");
    sseSource.addEventListener("fileChanged", (e) => {
      try {
        emit("fileChanged", JSON.parse(e.data));
      } catch (err) {
        console.error(err);
      }
    });
  }

  async function apiJson(url, options) {
    const res = await fetch(url, options);
    const data = await res.json();
    if (!res.ok || data.error) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  async function pickBrowserFile() {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".md,.markdown,.mdown,.mkd,.mdx,.txt,text/markdown,text/plain";
      input.onchange = async () => {
        const file = input.files && input.files[0];
        if (!file) return resolve({ cancelled: true });
        const content = await file.text();
        resolve({
          cancelled: false,
          virtualFile: {
            path: "local://" + file.name,
            name: file.name,
            content,
          },
        });
      };
      input.click();
    });
  }

  async function pickBrowserFolder() {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.webkitdirectory = true;
      input.multiple = true;
      input.onchange = async () => {
        const files = Array.from(input.files || []).filter((f) =>
          /\.(md|markdown|mdown|mkd|mdx|txt)$/i.test(f.name)
        );
        if (!files.length) return resolve({ cancelled: true });
        const entries = [];
        for (const f of files.slice(0, 150)) {
          const text = await f.text();
          entries.push({
            path: "local://" + (f.webkitRelativePath || f.name),
            relPath: f.webkitRelativePath || f.name,
            name: f.name,
            content: text,
          });
        }
        resolve({ cancelled: false, virtualFolder: entries });
      };
      input.click();
    });
  }

  async function invokeWeb(action, payload = {}) {
    ensureWebSSE();
    switch (action) {
      case "ready":
        return apiJson("/api/bootstrap");
      case "getSamplePath":
        return apiJson("/api/sample");
      case "readFile":
        return apiJson("/api/read?path=" + encodeURIComponent(payload.path));
      case "saveFile":
        return apiJson("/api/write", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: payload.path, content: payload.content }),
        });
      case "listDirectory":
        return apiJson("/api/tree?path=" + encodeURIComponent(payload.path || ""));
      case "watchFile":
        return apiJson("/api/watch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: payload.path }),
        });
      case "unwatchFile":
        return apiJson("/api/unwatch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: payload.path }),
        });
      case "openFileDialog":
        return pickBrowserFile();
      case "openFolderDialog":
        return pickBrowserFolder();
      case "exportHTML": {
        const blob = new Blob([payload.html], { type: "text/html;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = payload.filename || "export.html";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return { ok: true };
      }
      case "printDocument":
        window.print();
        return { ok: true };
      case "openExternalUrl":
        window.open(payload.url, "_blank", "noopener,noreferrer");
        return { ok: true };
      case "startWindowDrag":
      case "zoomWindow":
      case "updateWindowAppearance":
        return { ok: true };
      default:
        return { ok: true };
    }
  }

  window.Aether.bridge = {
    isNative,
    dirname,
    resolveRelativePath,
    resolveAssetUrl,
    on(event, handler) {
      if (listeners[event]) listeners[event].add(handler);
      return () => listeners[event] && listeners[event].delete(handler);
    },
    invoke(action, payload) {
      return isNative ? invokeNative(action, payload) : invokeWeb(action, payload);
    },
    ready: () => (isNative ? invokeNative("ready") : invokeWeb("ready")),
    getSamplePath: () => (isNative ? invokeNative("getSamplePath") : invokeWeb("getSamplePath")),
    openFileDialog: () => (isNative ? invokeNative("openFileDialog") : invokeWeb("openFileDialog")),
    openFolderDialog: () => (isNative ? invokeNative("openFolderDialog") : invokeWeb("openFolderDialog")),
    readFile: (path) => (isNative ? invokeNative("readFile", { path }) : invokeWeb("readFile", { path })),
    saveFile: (path, content) =>
      isNative ? invokeNative("saveFile", { path, content }) : invokeWeb("saveFile", { path, content }),
    listDirectory: (path) =>
      isNative ? invokeNative("listDirectory", { path }) : invokeWeb("listDirectory", { path }),
    watchFile: (path) => (isNative ? invokeNative("watchFile", { path }) : invokeWeb("watchFile", { path })),
    unwatchFile: (path) =>
      isNative ? invokeNative("unwatchFile", { path }) : invokeWeb("unwatchFile", { path }),
    exportHTML: (filename, html) =>
      isNative ? invokeNative("exportHTML", { filename, html }) : invokeWeb("exportHTML", { filename, html }),
    printDocument: () => (isNative ? invokeNative("printDocument") : invokeWeb("printDocument")),
    openExternalUrl: (url) =>
      isNative ? invokeNative("openExternalUrl", { url }) : invokeWeb("openExternalUrl", { url }),
    startWindowDrag: () => (isNative ? invokeNative("startWindowDrag") : Promise.resolve()),
    zoomWindow: () => (isNative ? invokeNative("zoomWindow") : Promise.resolve()),
    updateWindowAppearance: (theme) =>
      isNative ? invokeNative("updateWindowAppearance", { theme }) : Promise.resolve(),
  };
})();
