// HairAct for macOS: a native window around the local HairAct server, which it starts and stops.
import Cocoa
import WebKit

final class App: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate {
    let url = URL(string: "http://localhost:8765/")!
    let root = Bundle.main.object(forInfoDictionaryKey: "HairActRoot") as! String
    var window: NSWindow!
    var web: WKWebView!
    var server: Process?

    func applicationDidFinishLaunching(_ note: Notification) {
        buildMenu()
        let config = WKWebViewConfiguration()
        web = WKWebView(frame: .zero, configuration: config)
        web.uiDelegate = self
        web.navigationDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "HairAct"
        window.minSize = NSSize(width: 900, height: 640)
        window.contentView = web
        window.center()
        window.setFrameAutosaveName("main")
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        message("Starting HairAct…")
        ping { up in
            if !up { self.startServer() }
            self.waitForServer(tries: 120)
        }
    }

    func startServer() {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: root + "/backend/.venv/bin/python")
        p.arguments = ["-m", "uvicorn", "hairact.app:app", "--host", "127.0.0.1", "--port", "8765"]
        p.currentDirectoryURL = URL(fileURLWithPath: root + "/backend")
        var env = ProcessInfo.processInfo.environment
        let home = NSHomeDirectory()
        env["PATH"] = "\(home)/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" // ffmpeg
        env["HF_HUB_OFFLINE"] = "1"
        p.environment = env
        let log = root + "/data/app-server.log"
        try? FileManager.default.createDirectory(atPath: root + "/data", withIntermediateDirectories: true)
        FileManager.default.createFile(atPath: log, contents: nil)
        if let h = FileHandle(forWritingAtPath: log) { p.standardOutput = h; p.standardError = h }
        do { try p.run(); server = p } catch { message("Could not start the server: \(error.localizedDescription)") }
    }

    func ping(_ done: @escaping (Bool) -> Void) {
        var req = URLRequest(url: url.appendingPathComponent("api/status"))
        req.timeoutInterval = 2
        URLSession.shared.dataTask(with: req) { _, res, _ in
            DispatchQueue.main.async { done((res as? HTTPURLResponse)?.statusCode == 200) }
        }.resume()
    }

    func waitForServer(tries: Int) {
        ping { up in
            if up { self.web.load(URLRequest(url: self.url)); return }
            if tries == 0 || self.server?.isRunning == false {
                self.message("HairAct could not start. See \(self.root)/data/app-server.log")
                return
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.waitForServer(tries: tries - 1) }
        }
    }

    func message(_ text: String) {
        web.loadHTMLString("<body style='background:#0c0b0f;color:#e0b36a;font:20px -apple-system;display:grid;place-items:center;height:95vh'>\(text)</body>", baseURL: nil)
    }

    // Upload buttons
    func webView(_ w: WKWebView, runOpenPanelWith params: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo,
                 completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = params.allowsMultipleSelection
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    // Camera, for our own page only
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo,
                 type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host == "localhost" && type == .camera ? .grant : .deny)
    }

    // "Save image" and "Record video"
    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.shouldPerformDownload ? .download : .allow)
    }
    func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }
    func download(_ d: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.beginSheetModal(for: window) { result in
            guard result == .OK, let dest = panel.url else { return completionHandler(nil) }
            try? FileManager.default.removeItem(at: dest) // the panel already confirmed replacing it
            completionHandler(dest)
        }
    }

    func buildMenu() {
        let main = NSMenu()
        func add(_ title: String, _ items: [(String, Selector, String)]) {
            let menu = NSMenu(title: title)
            for (t, a, k) in items { menu.addItem(withTitle: t, action: a, keyEquivalent: k) }
            let holder = NSMenuItem()
            holder.submenu = menu
            main.addItem(holder)
        }
        add("HairAct", [("Hide HairAct", #selector(NSApplication.hide(_:)), "h"),
                        ("Quit HairAct", #selector(NSApplication.terminate(_:)), "q")])
        add("Edit", [("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"),
                     ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a")])
        add("View", [("Reload", #selector(reload), "r")])
        add("Window", [("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"),
                       ("Close", #selector(NSWindow.performClose(_:)), "w")])
        NSApp.mainMenu = main
    }

    @objc func reload() { web.load(URLRequest(url: url)) }
    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ note: Notification) { server?.terminate() }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
