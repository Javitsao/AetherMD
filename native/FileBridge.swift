import Foundation
import WebKit

final class AetherSchemeHandler: NSObject, WKURLSchemeHandler {
    private let appRootURL: URL
    private let lock = NSLock()
    private var stoppedTasks = Set<ObjectIdentifier>()

    init(appRootURL: URL) {
        self.appRootURL = appRootURL
        super.init()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        let taskId = ObjectIdentifier(urlSchemeTask)
        lock.lock()
        stoppedTasks.remove(taskId)
        lock.unlock()

        guard let url = urlSchemeTask.request.url else {
            finishWithError(urlSchemeTask, code: 400, message: "Invalid URL")
            return
        }

        var targetFileURL: URL?

        if url.path == "/local-asset" {
            let comps = URLComponents(url: url, resolvingAgainstBaseURL: false)
            if let assetPath = comps?.queryItems?.first(where: { $0.name == "path" })?.value {
                targetFileURL = URL(fileURLWithPath: assetPath).standardizedFileURL
            }
        } else {
            var relPath = url.path
            if relPath.isEmpty || relPath == "/" {
                relPath = "/index.html"
            }
            let cleanRel = relPath.hasPrefix("/") ? String(relPath.dropFirst()) : relPath
            let candidate = appRootURL.appendingPathComponent(cleanRel).standardizedFileURL
            if candidate.path.hasPrefix(appRootURL.standardizedFileURL.path) {
                targetFileURL = candidate
            }
        }

        guard let fileURL = targetFileURL,
              FileManager.default.fileExists(atPath: fileURL.path),
              let data = try? Data(contentsOf: fileURL) else {
            finishWithError(urlSchemeTask, code: 404, message: "Resource not found")
            return
        }

        let mime = mimeType(for: fileURL.pathExtension.lowercased())
        let headers: [String: String] = [
            "Content-Type": mime,
            "Content-Length": "\(data.count)",
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-cache"
        ]

        guard let response = HTTPURLResponse(
            url: url,
            statusCode: 200,
            httpVersion: "HTTP/1.1",
            headerFields: headers
        ) else {
            finishWithError(urlSchemeTask, code: 500, message: "Failed to build response")
            return
        }

        lock.lock()
        let isStopped = stoppedTasks.contains(taskId)
        lock.unlock()
        if isStopped { return }

        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        let taskId = ObjectIdentifier(urlSchemeTask)
        lock.lock()
        stoppedTasks.insert(taskId)
        lock.unlock()
    }

    private func finishWithError(_ task: WKURLSchemeTask, code: Int, message: String) {
        let taskId = ObjectIdentifier(task)
        lock.lock()
        let isStopped = stoppedTasks.contains(taskId)
        lock.unlock()
        if isStopped { return }

        let data = Data(message.utf8)
        if let url = task.request.url,
           let response = HTTPURLResponse(
               url: url,
               statusCode: code,
               httpVersion: "HTTP/1.1",
               headerFields: [
                   "Content-Type": "text/plain; charset=utf-8",
                   "Content-Length": "\(data.count)",
                   "Access-Control-Allow-Origin": "*"
               ]
           ) {
            task.didReceive(response)
            task.didReceive(data)
            task.didFinish()
        } else {
            task.didFailWithError(NSError(domain: "AetherScheme", code: code, userInfo: [NSLocalizedDescriptionKey: message]))
        }
    }

    private func mimeType(for ext: String) -> String {
        switch ext {
        case "html", "htm": return "text/html; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "js", "mjs": return "application/javascript; charset=utf-8"
        case "json": return "application/json; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp": return "image/webp"
        case "gif": return "image/gif"
        case "ico": return "image/x-icon"
        case "woff2": return "font/woff2"
        case "woff": return "font/woff"
        case "ttf": return "font/ttf"
        case "md", "markdown", "txt": return "text/plain; charset=utf-8"
        default: return "application/octet-stream"
        }
    }
}

final class FileBridgeService {
    private static let allowedExtensions: Set<String> = ["md", "markdown", "mdown", "mkd", "mdx", "txt"]
    private static let skippedDirs: Set<String> = [".git", "node_modules", ".DS_Store", "dist", "build", "__pycache__", ".Trash"]

    private var watchedMtimes: [String: Date] = [:]
    private var sources: [String: DispatchSourceFileSystemObject] = [:]
    private var selfSaveTimestamps: [String: Date] = [:]
    private var pollTimer: Timer?
    private let lock = NSLock()

    var onFileChanged: ((String, String) -> Void)?

    init() {
        pollTimer = Timer.scheduledTimer(withTimeInterval: 0.75, repeats: true) { [weak self] _ in
            self?.pollWatchedFiles()
        }
    }

    deinit {
        pollTimer?.invalidate()
        for src in sources.values {
            src.cancel()
        }
    }

    func canonicalPath(_ path: String) -> String {
        return URL(fileURLWithPath: path).resolvingSymlinksInPath().path
    }

    func listDirectory(at path: String, depth: Int = 0) -> [[String: Any]] {
        guard depth < 6 else { return [] }
        let fm = FileManager.default
        let url = URL(fileURLWithPath: canonicalPath(path))
        guard let items = try? fm.contentsOfDirectory(
            at: url,
            includingPropertiesForKeys: [.isDirectoryKey],
            options: [.skipsHiddenFiles]
        ) else {
            return []
        }

        var dirs: [[String: Any]] = []
        var files: [[String: Any]] = []

        for item in items {
            let name = item.lastPathComponent
            if Self.skippedDirs.contains(name) { continue }
            let isDir = (try? item.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) ?? false
            if isDir {
                let children = listDirectory(at: item.path, depth: depth + 1)
                if !children.isEmpty {
                    dirs.append([
                        "name": name,
                        "path": item.path,
                        "isDirectory": true,
                        "children": children
                    ])
                }
            } else {
                let ext = item.pathExtension.lowercased()
                if Self.allowedExtensions.contains(ext) {
                    files.append([
                        "name": name,
                        "path": item.path,
                        "isDirectory": false
                    ])
                }
            }
        }

        dirs.sort { ($0["name"] as? String ?? "").localizedStandardCompare($1["name"] as? String ?? "") == .orderedAscending }
        files.sort { ($0["name"] as? String ?? "").localizedStandardCompare($1["name"] as? String ?? "") == .orderedAscending }
        return dirs + files
    }

    func readFile(at path: String) throws -> String {
        return try String(contentsOfFile: canonicalPath(path), encoding: .utf8)
    }

    func saveFile(at path: String, content: String) throws {
        let p = canonicalPath(path)
        lock.lock()
        selfSaveTimestamps[p] = Date()
        lock.unlock()
        try content.write(toFile: p, atomically: true, encoding: .utf8)
        if let mtime = modificationDate(for: p) {
            lock.lock()
            watchedMtimes[p] = mtime
            lock.unlock()
        }
    }

    func watchFile(at path: String) {
        let p = canonicalPath(path)
        lock.lock()
        watchedMtimes[p] = modificationDate(for: p) ?? Date()
        lock.unlock()
        attachDispatchSource(for: p)
    }

    func unwatchFile(at path: String) {
        let p = canonicalPath(path)
        lock.lock()
        watchedMtimes.removeValue(forKey: p)
        if let src = sources.removeValue(forKey: p) {
            src.cancel()
        }
        lock.unlock()
    }

    private func attachDispatchSource(for path: String) {
        lock.lock()
        if let old = sources.removeValue(forKey: path) {
            old.cancel()
        }
        lock.unlock()

        let fd = open(path, O_EVTONLY)
        guard fd >= 0 else { return }

        let src = DispatchSource.makeFileSystemObjectSource(
            fileDescriptor: fd,
            eventMask: [.write, .rename, .delete, .extend, .attrib],
            queue: DispatchQueue.global(qos: .utility)
        )

        src.setEventHandler { [weak self] in
            guard let self = self else { return }
            let flags = src.data
            if flags.contains(.rename) || flags.contains(.delete) {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) {
                    self.attachDispatchSource(for: path)
                    self.checkAndEmitChange(for: path)
                }
            } else {
                DispatchQueue.main.async {
                    self.checkAndEmitChange(for: path)
                }
            }
        }

        src.setCancelHandler {
            close(fd)
        }

        lock.lock()
        sources[path] = src
        lock.unlock()
        src.resume()
    }

    private func pollWatchedFiles() {
        lock.lock()
        let paths = Array(watchedMtimes.keys)
        lock.unlock()
        for p in paths {
            checkAndEmitChange(for: p)
        }
    }

    private func checkAndEmitChange(for path: String) {
        guard let mtime = modificationDate(for: path) else { return }

        lock.lock()
        if let lastSave = selfSaveTimestamps[path], Date().timeIntervalSince(lastSave) < 0.7 {
            watchedMtimes[path] = mtime
            lock.unlock()
            return
        }
        let prev = watchedMtimes[path]
        guard prev == nil || mtime > prev! else {
            lock.unlock()
            return
        }
        watchedMtimes[path] = mtime
        lock.unlock()

        if let content = try? String(contentsOfFile: path, encoding: .utf8) {
            DispatchQueue.main.async { [weak self] in
                self?.onFileChanged?(path, content)
            }
        }
    }

    private func modificationDate(for path: String) -> Date? {
        let attrs = try? FileManager.default.attributesOfItem(atPath: path)
        return attrs?[.modificationDate] as? Date
    }
}
