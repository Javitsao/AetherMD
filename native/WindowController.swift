import AppKit
import WebKit
import UniformTypeIdentifiers

final class AetherWebView: WKWebView {
    var onFilesDropped: (([URL]) -> Void)?
    var onDragHoverChanged: ((Bool) -> Void)?

    override init(frame frameRect: NSRect, configuration: WKWebViewConfiguration) {
        super.init(frame: frameRect, configuration: configuration)
        registerForDraggedTypes([.fileURL])
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        registerForDraggedTypes([.fileURL])
    }

    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        if hasValidDroppedURLs(sender) {
            onDragHoverChanged?(true)
            return .copy
        }
        return []
    }

    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation {
        return hasValidDroppedURLs(sender) ? .copy : []
    }

    override func draggingExited(_ sender: NSDraggingInfo?) {
        onDragHoverChanged?(false)
    }

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        onDragHoverChanged?(false)
        let urls = extractDroppedURLs(sender)
        guard !urls.isEmpty else { return false }
        onFilesDropped?(urls)
        return true
    }

    private func hasValidDroppedURLs(_ info: NSDraggingInfo) -> Bool {
        return !extractDroppedURLs(info).isEmpty
    }

    private func extractDroppedURLs(_ info: NSDraggingInfo) -> [URL] {
        guard let urls = info.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [
            .urlReadingFileURLsOnly: true
        ]) as? [URL] else {
            return []
        }
        let allowed: Set<String> = ["md", "markdown", "mdown", "mkd", "mdx", "txt"]
        return urls.filter { url in
            var isDir: ObjCBool = false
            FileManager.default.fileExists(atPath: url.path, isDirectory: &isDir)
            return isDir.boolValue || allowed.contains(url.pathExtension.lowercased())
        }
    }
}

final class MainWindowController: NSWindowController, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
    private var webView: AetherWebView!
    private let fileService = FileBridgeService()
    private var pendingURLs: [URL] = []
    private var isWebReady = false
    private let appRootURL: URL
    private let sampleFileURL: URL

    init(appRootURL: URL, sampleFileURL: URL, initialURLs: [URL]) {
        self.appRootURL = appRootURL
        self.sampleFileURL = sampleFileURL
        self.pendingURLs = initialURLs

        let rect = NSRect(x: 0, y: 0, width: 1320, height: 860)
        let window = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        window.title = "AetherMD"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isOpaque = false
        window.backgroundColor = .clear
        window.minSize = NSSize(width: 860, height: 560)
        window.appearance = NSAppearance(named: .darkAqua)
        window.center()
        window.setFrameAutosaveName("AetherMDMainWindow")

        super.init(window: window)
        setupViews(frame: rect)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    private func setupViews(frame: NSRect) {
        guard let window = self.window else { return }

        let vibrancy = NSVisualEffectView(frame: frame)
        vibrancy.autoresizingMask = [.width, .height]
        vibrancy.blendingMode = .behindWindow
        vibrancy.material = .underWindowBackground
        vibrancy.state = .active

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(AetherSchemeHandler(appRootURL: appRootURL), forURLScheme: "aether")
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "aether")
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")

        webView = AetherWebView(frame: frame, configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        webView.onFilesDropped = { [weak self] urls in
            self?.handleOpenedURLs(urls)
        }
        webView.onDragHoverChanged = { [weak self] active in
            self?.sendNativeEvent("dragHover", payload: ["active": active])
        }

        fileService.onFileChanged = { [weak self] path, content in
            self?.sendNativeEvent("fileChanged", payload: ["path": path, "content": content])
        }

        vibrancy.addSubview(webView)
        window.contentView = vibrancy

        if let indexURL = URL(string: "aether://app/index.html") {
            webView.load(URLRequest(url: indexURL))
        }
    }

    func handleOpenedURLs(_ urls: [URL]) {
        guard !urls.isEmpty else { return }
        if !isWebReady {
            pendingURLs.append(contentsOf: urls)
            return
        }
        let items = describeURLs(urls)
        sendNativeEvent("openPaths", payload: ["paths": items])
    }

    func sendCommand(_ name: String) {
        sendNativeEvent("command", payload: ["name": name])
    }

    private func describeURLs(_ urls: [URL]) -> [[String: Any]] {
        return urls.map { url in
            let p = fileService.canonicalPath(url.path)
            var isDir: ObjCBool = false
            FileManager.default.fileExists(atPath: p, isDirectory: &isDir)
            return ["path": p, "isDirectory": isDir.boolValue]
        }
    }

    private func sendNativeEvent(_ type: String, payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else {
            return
        }
        let js = "window.Aether && window.Aether.nativeEvent && window.Aether.nativeEvent(\"\(type)\", \(json));"
        DispatchQueue.main.async { [weak self] in
            self?.webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    // MARK: - WKScriptMessageHandlerWithReply
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        guard let body = message.body as? [String: Any],
              let action = body["action"] as? String else {
            replyHandler(nil, "Invalid bridge message")
            return
        }

        switch action {
        case "ready":
            isWebReady = true
            let initial = describeURLs(pendingURLs)
            pendingURLs.removeAll()
            let sample = FileManager.default.fileExists(atPath: sampleFileURL.path) ? fileService.canonicalPath(sampleFileURL.path) : ""
            replyHandler(["samplePath": sample, "initialPaths": initial], nil)

        case "getSamplePath":
            let sample = FileManager.default.fileExists(atPath: sampleFileURL.path) ? fileService.canonicalPath(sampleFileURL.path) : ""
            replyHandler(["path": sample], nil)

        case "openFileDialog":
            presentOpenFilePanel(replyHandler: replyHandler)

        case "openFolderDialog":
            presentOpenFolderPanel(replyHandler: replyHandler)

        case "readFile":
            guard let path = body["path"] as? String else {
                replyHandler(nil, "Missing path")
                return
            }
            let canon = fileService.canonicalPath(path)
            do {
                let content = try fileService.readFile(at: canon)
                replyHandler(["path": canon, "content": content], nil)
            } catch {
                replyHandler(["error": error.localizedDescription], nil)
            }

        case "saveFile":
            guard let path = body["path"] as? String,
                  let content = body["content"] as? String else {
                replyHandler(nil, "Missing path or content")
                return
            }
            do {
                try fileService.saveFile(at: path, content: content)
                replyHandler(["ok": true], nil)
            } catch {
                replyHandler(["error": error.localizedDescription], nil)
            }

        case "listDirectory":
            guard let path = body["path"] as? String else {
                replyHandler(["root": "", "entries": []], nil)
                return
            }
            let canon = fileService.canonicalPath(path)
            let entries = fileService.listDirectory(at: canon)
            replyHandler(["root": canon, "entries": entries], nil)

        case "watchFile":
            if let path = body["path"] as? String {
                fileService.watchFile(at: path)
            }
            replyHandler(["ok": true], nil)

        case "unwatchFile":
            if let path = body["path"] as? String {
                fileService.unwatchFile(at: path)
            }
            replyHandler(["ok": true], nil)

        case "exportHTML":
            let filename = (body["filename"] as? String) ?? "export.html"
            let html = (body["html"] as? String) ?? ""
            presentSavePanel(filename: filename, content: html, allowedTypes: [.html], replyHandler: replyHandler)

        case "saveSVG":
            let filename = (body["filename"] as? String) ?? "diagram.svg"
            let svg = (body["svg"] as? String) ?? ""
            let svgType = UTType(filenameExtension: "svg") ?? .xml
            presentSavePanel(filename: filename, content: svg, allowedTypes: [svgType], replyHandler: replyHandler)

        case "copyText":
            let text = (body["text"] as? String) ?? ""
            let pb = NSPasteboard.general
            pb.clearContents()
            pb.setString(text, forType: .string)
            replyHandler(["ok": true], nil)

        case "copyRichText":
            let html = (body["html"] as? String) ?? ""
            let plain = (body["plainText"] as? String) ?? ""
            let pb = NSPasteboard.general
            pb.clearContents()
            pb.setString(html, forType: .html)
            pb.setString(plain, forType: .string)
            replyHandler(["ok": true], nil)

        case "printDocument":
            runPrintOperation()
            replyHandler(["ok": true], nil)

        case "openExternalUrl":
            if let urlStr = body["url"] as? String, let url = URL(string: urlStr) {
                NSWorkspace.shared.open(url)
            }
            replyHandler(["ok": true], nil)

        case "startWindowDrag":
            if let event = NSApp.currentEvent, event.type == .leftMouseDown || event.type == .leftMouseDragged {
                window?.performDrag(with: event)
            }
            replyHandler(["ok": true], nil)

        case "zoomWindow":
            window?.zoom(nil)
            replyHandler(["ok": true], nil)

        case "updateWindowAppearance":
            if let theme = body["theme"] as? String {
                window?.appearance = NSAppearance(named: theme == "alabaster" ? .aqua : .darkAqua)
            }
            replyHandler(["ok": true], nil)

        default:
            replyHandler(["ok": true], nil)
        }
    }

    private func presentOpenFilePanel(replyHandler: @escaping (Any?, String?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = true
        panel.allowedContentTypes = [
            UTType(filenameExtension: "md") ?? .plainText,
            UTType(filenameExtension: "markdown") ?? .plainText,
            .plainText
        ]
        panel.beginSheetModal(for: window!) { resp in
            if resp == .OK {
                replyHandler(["cancelled": false, "paths": panel.urls.map { $0.path }], nil)
            } else {
                replyHandler(["cancelled": true], nil)
            }
        }
    }

    private func presentOpenFolderPanel(replyHandler: @escaping (Any?, String?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.allowsMultipleSelection = false
        panel.beginSheetModal(for: window!) { resp in
            if resp == .OK, let url = panel.url {
                replyHandler(["cancelled": false, "path": url.path], nil)
            } else {
                replyHandler(["cancelled": true], nil)
            }
        }
    }

    private func presentSavePanel(filename: String, content: String, allowedTypes: [UTType], replyHandler: @escaping (Any?, String?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = filename
        panel.allowedContentTypes = allowedTypes
        panel.beginSheetModal(for: window!) { resp in
            if resp == .OK, let url = panel.url {
                do {
                    try content.write(to: url, atomically: true, encoding: .utf8)
                    replyHandler(["ok": true, "path": url.path], nil)
                } catch {
                    replyHandler(["error": error.localizedDescription], nil)
                }
            } else {
                replyHandler(["cancelled": true], nil)
            }
        }
    }

    private func runPrintOperation() {
        guard let window = self.window else { return }
        let printInfo = NSPrintInfo.shared.copy() as! NSPrintInfo
        printInfo.topMargin = 36
        printInfo.bottomMargin = 36
        printInfo.leftMargin = 36
        printInfo.rightMargin = 36
        printInfo.isHorizontallyCentered = true
        printInfo.isVerticallyCentered = false

        let op = webView.printOperation(with: printInfo)
        op.showsPrintPanel = true
        op.showsProgressPanel = true
        op.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }

    // MARK: - WKNavigationDelegate
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        if url.scheme == "aether" || url.scheme == "about" {
            decisionHandler(.allow)
            return
        }
        if url.scheme == "http" || url.scheme == "https" || url.scheme == "mailto" {
            NSWorkspace.shared.open(url)
        }
        decisionHandler(.cancel)
    }
}
