import AppKit

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var mainWindowController: MainWindowController?
    private var launchURLs: [URL] = []

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        setupMenuBar()

        let cliURLs = parseCommandLineURLs()
        if !cliURLs.isEmpty {
            launchURLs.append(contentsOf: cliURLs)
        }

        let (appRoot, sampleFile) = resolveBundlePaths()
        let controller = MainWindowController(
            appRootURL: appRoot,
            sampleFileURL: sampleFile,
            initialURLs: launchURLs
        )
        launchURLs.removeAll()
        mainWindowController = controller
        controller.showWindow(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        if let controller = mainWindowController {
            controller.handleOpenedURLs(urls)
            controller.showWindow(nil)
            NSApp.activate(ignoringOtherApps: true)
        } else {
            launchURLs.append(contentsOf: urls)
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    private func resolveBundlePaths() -> (URL, URL) {
        let fm = FileManager.default
        if let resURL = Bundle.main.resourceURL {
            let bundledApp = resURL.appendingPathComponent("app")
            let bundledSample = resURL.appendingPathComponent("samples/welcome.md")
            if fm.fileExists(atPath: bundledApp.appendingPathComponent("index.html").path) {
                return (bundledApp, bundledSample)
            }
        }
        // Fallback when running unbundled during dev
        let cwd = URL(fileURLWithPath: fm.currentDirectoryPath)
        return (cwd.appendingPathComponent("app"), cwd.appendingPathComponent("samples/welcome.md"))
    }

    private func parseCommandLineURLs() -> [URL] {
        var result: [URL] = []
        let args = CommandLine.arguments.dropFirst()
        for arg in args {
            if arg.hasPrefix("-") { continue }
            let expanded = (arg as NSString).expandingTildeInPath
            let url = URL(fileURLWithPath: expanded).standardizedFileURL
            if FileManager.default.fileExists(atPath: url.path) {
                result.append(url)
            }
        }
        return result
    }

    // MARK: - Menu Actions
    @objc private func menuOpenFile() { mainWindowController?.sendCommand("openFile") }
    @objc private func menuOpenFolder() { mainWindowController?.sendCommand("openFolder") }
    @objc private func menuExportHTML() { mainWindowController?.sendCommand("exportHTML") }
    @objc private func menuPrint() { mainWindowController?.sendCommand("print") }
    @objc private func menuSettings() { mainWindowController?.sendCommand("openSettings") }
    @objc private func menuCommandPalette() { mainWindowController?.sendCommand("commandPalette") }
    @objc private func menuToggleSidebar() { mainWindowController?.sendCommand("toggleSidebar") }
    @objc private func menuToggleZen() { mainWindowController?.sendCommand("toggleZen") }
    @objc private func menuToggleStyle() { mainWindowController?.sendCommand("toggleStyle") }

    private func setupMenuBar() {
        let mainMenu = NSMenu()
        NSApp.mainMenu = mainMenu

        // App Menu
        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu()
        appItem.submenu = appMenu
        appMenu.addItem(withTitle: "關於 AetherMD", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "偏好設定...", action: #selector(menuSettings), keyEquivalent: ",")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "隱藏 AetherMD", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(withTitle: "結束 AetherMD", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")

        // File Menu
        let fileItem = NSMenuItem()
        mainMenu.addItem(fileItem)
        let fileMenu = NSMenu(title: "檔案")
        fileItem.submenu = fileMenu
        fileMenu.addItem(withTitle: "開啟檔案...", action: #selector(menuOpenFile), keyEquivalent: "o")
        let openFolderItem = NSMenuItem(title: "開啟資料夾...", action: #selector(menuOpenFolder), keyEquivalent: "O")
        openFolderItem.keyEquivalentModifierMask = [.command, .shift]
        fileMenu.addItem(openFolderItem)
        fileMenu.addItem(.separator())
        fileMenu.addItem(withTitle: "匯出獨立 HTML...", action: #selector(menuExportHTML), keyEquivalent: "")
        fileMenu.addItem(withTitle: "列印 / 匯出 PDF...", action: #selector(menuPrint), keyEquivalent: "p")

        // Edit Menu (essential for Copy/Paste/Undo inside WKWebView)
        let editItem = NSMenuItem()
        mainMenu.addItem(editItem)
        let editMenu = NSMenu(title: "編輯")
        editItem.submenu = editMenu
        editMenu.addItem(withTitle: "復原", action: Selector(("undo:")), keyEquivalent: "z")
        let redoItem = NSMenuItem(title: "重做", action: Selector(("redo:")), keyEquivalent: "Z")
        redoItem.keyEquivalentModifierMask = [.command, .shift]
        editMenu.addItem(redoItem)
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "剪下", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "拷貝", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "貼上", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "全選", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")

        // View Menu
        let viewItem = NSMenuItem()
        mainMenu.addItem(viewItem)
        let viewMenu = NSMenu(title: "檢視")
        viewItem.submenu = viewMenu
        viewMenu.addItem(withTitle: "指令中樞 (⌘K)", action: #selector(menuCommandPalette), keyEquivalent: "")
        viewMenu.addItem(withTitle: "切換側邊欄 (⌘B)", action: #selector(menuToggleSidebar), keyEquivalent: "")
        viewMenu.addItem(withTitle: "切換風格 Precision / CyberHUD", action: #selector(menuToggleStyle), keyEquivalent: "")
        viewMenu.addItem(withTitle: "Zen 沉浸閱讀模式 (⌘\\)", action: #selector(menuToggleZen), keyEquivalent: "")

        // Window Menu
        let winItem = NSMenuItem()
        mainMenu.addItem(winItem)
        let winMenu = NSMenu(title: "視窗")
        winItem.submenu = winMenu
        winMenu.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        winMenu.addItem(withTitle: "縮放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        NSApp.windowsMenu = winMenu
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
