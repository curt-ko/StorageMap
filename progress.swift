// 儲存地圖（Mac App）：用自己的視窗打開儲存地圖網頁；搬東西時 Dock 圖示下面顯示進度條。
// 只會有這一個圖示。儲存地圖在背景搬東西時也會叫它出來（不開視窗，只顯示進度條），搬完自己關掉。
import Cocoa
import WebKit

let dir = FileManager.default.homeDirectoryForCurrentUser.path + "/StorageMap/"

func log(_ t: String) {
    let line = "\(Date()) \(t)\n", p = dir + "progress.log"
    if let h = FileHandle(forWritingAtPath: p) {
        h.seekToEndOfFile(); h.write(line.data(using: .utf8)!); h.closeFile()
    } else {
        try? line.write(toFile: p, atomically: true, encoding: .utf8)
    }
}

/// Dock 圖示：原本的圖示＋下面一條進度條
final class Tile: NSView {
    var p: Double = 0
    let icon: NSImage? = NSApp.applicationIconImage

    override func draw(_ dirtyRect: NSRect) {
        icon?.draw(in: bounds)
        let w = bounds.width * 0.78, h = max(8, bounds.height * 0.12)
        let box = NSRect(x: (bounds.width - w) / 2, y: bounds.height * 0.05, width: w, height: h)
        NSColor(white: 0.12, alpha: 0.85).setFill()
        NSBezierPath(roundedRect: box, xRadius: h / 2, yRadius: h / 2).fill()
        let i = h * 0.2, ih = h - 2 * i
        let fw = max(ih, (w - 2 * i) * CGFloat(min(1, max(0, p))))
        NSColor.systemBlue.setFill()
        NSBezierPath(roundedRect: NSRect(x: box.minX + i, y: box.minY + i, width: fw, height: ih),
                     xRadius: ih / 2, yRadius: ih / 2).fill()
    }
}

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, NSWindowDelegate {
    let tile = Tile()
    var showing = false
    var idle = 0
    var timer: Timer?
    var window: NSWindow?
    var web: WKWebView?

    func applicationDidFinishLaunching(_ n: Notification) {
        menus()
        let bg = CommandLine.arguments.contains("--bg")
        log(bg ? "啟動（背景，只顯示進度）" : "啟動")
        if !bg { open() }
        tick()
        timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in self?.tick() }
    }

    // MARK: 視窗

    /// 網址：手機版網頁，帶上連線資料（第一次打開就能直接用）
    func page() -> URL {
        var web = "", hash = ""
        if let d = FileManager.default.contents(atPath: dir + "app.json"),
           let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] {
            if let w = o["web"] as? String, w.hasPrefix("https://") { web = w.hasSuffix("/") ? w : w + "/" }
            if let api = o["api"] as? String, let key = o["key"] as? String,
               let j = try? JSONSerialization.data(withJSONObject: ["api": api, "key": key]) {
                let b = j.base64EncodedString().replacingOccurrences(of: "+", with: "-")
                    .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
                hash = "#k=" + b
            }
        }
        if web.isEmpty { return URL(fileURLWithPath: dir + "index.html") }     // 還沒設定手機版網址：開本機的目錄
        return URL(string: web + hash) ?? URL(string: web)!
    }

    func open() {
        if let w = window {
            w.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            return
        }
        let c = WKWebViewConfiguration()
        c.websiteDataStore = .default()
        let v = WKWebView(frame: NSRect(x: 0, y: 0, width: 1200, height: 800), configuration: c)
        v.navigationDelegate = self
        v.uiDelegate = self
        v.allowsBackForwardNavigationGestures = false
        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1200, height: 800),
                         styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        w.title = "儲存地圖"
        w.contentView = v
        w.minSize = NSSize(width: 420, height: 500)
        w.isReleasedWhenClosed = false
        w.delegate = self
        w.center()
        w.setFrameAutosaveName("StorageMapWindow")
        w.appearance = NSAppearance(named: .darkAqua)
        window = w
        web = v
        let u = page()
        if u.isFileURL { v.loadFileURL(u, allowingReadAccessTo: URL(fileURLWithPath: dir)) } else { v.load(URLRequest(url: u)) }
        w.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func windowWillClose(_ n: Notification) {
        idle = 0
    }

    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows f: Bool) -> Bool {
        open()
        return false
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { false }

    @objc func reload() { web?.reload() }

    // 外部連結用瀏覽器開；storagemap:// 交給「在 Finder 開啟」
    func webView(_ v: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler h: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = a.request.url else { return h(.cancel) }
        let s = u.scheme ?? ""
        if s == "http" || s == "https" || s == "about" || s == "blob" || s == "data" {
            if a.targetFrame == nil || (a.navigationType == .linkActivated && u.host != page().host) {
                NSWorkspace.shared.open(u)
                return h(.cancel)
            }
            return h(.allow)
        }
        NSWorkspace.shared.open(u)
        h(.cancel)
    }

    func webView(_ v: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
        if let u = a.request.url { NSWorkspace.shared.open(u) }
        return nil
    }

    func webView(_ v: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler h: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = m; a.addButton(withTitle: "好"); a.runModal(); h()
    }

    func webView(_ v: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler h: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = m; a.addButton(withTitle: "好"); a.addButton(withTitle: "取消")
        h(a.runModal() == .alertFirstButtonReturn)
    }

    func menus() {
        let main = NSMenu()
        let appItem = NSMenuItem(); main.addItem(appItem)
        let am = NSMenu()
        am.addItem(withTitle: "隱藏儲存地圖", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        am.addItem(.separator())
        am.addItem(withTitle: "結束儲存地圖", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = am
        let editItem = NSMenuItem(); main.addItem(editItem)
        let em = NSMenu(title: "編輯")
        em.addItem(withTitle: "還原", action: Selector(("undo:")), keyEquivalent: "z")
        em.addItem(withTitle: "重做", action: Selector(("redo:")), keyEquivalent: "Z")
        em.addItem(.separator())
        em.addItem(withTitle: "剪下", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        em.addItem(withTitle: "拷貝", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        em.addItem(withTitle: "貼上", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        em.addItem(withTitle: "全選", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = em
        let viewItem = NSMenuItem(); main.addItem(viewItem)
        let vm = NSMenu(title: "顯示方式")
        let r = NSMenuItem(title: "重新載入", action: #selector(reload), keyEquivalent: "r"); r.target = self
        vm.addItem(r)
        viewItem.submenu = vm
        let winItem = NSMenuItem(); main.addItem(winItem)
        let wm = NSMenu(title: "視窗")
        wm.addItem(withTitle: "縮到最小", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        wm.addItem(withTitle: "關閉", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        winItem.submenu = wm
        NSApp.mainMenu = main
        NSApp.windowsMenu = wm
    }

    // MARK: 進度

    /// 進行中的工作合起來的進度（0～1）；沒有在搬就是 nil
    func progress() -> Double? {
        guard let d = FileManager.default.contents(atPath: dir + "status.json"),
              let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any],
              let jobs = o["jobs"] as? [String: Any] else { return nil }
        if let c = (o["check"] as? NSNumber)?.doubleValue, Date().timeIntervalSince1970 - c > 900 { return nil }
        var done = 0.0, total = 0.0
        for (_, v) in jobs {
            guard let j = v as? [String: Any], let s = j["state"] as? String,
                  s == "copying" || s == "uploading" else { continue }
            let t = (j["total"] as? NSNumber)?.doubleValue ?? 0
            if t > 0 {
                done += (j["done"] as? NSNumber)?.doubleValue ?? 0
                total += t
            }
        }
        return total > 0 ? done / total : nil
    }

    func tick() {
        let p = progress()
        if let p = p {
            idle = 0
            tile.p = p
            // Dock 重新啟動時會丟掉自訂圖示，所以每次都重新放上
            if NSApp.dockTile.contentView !== tile { NSApp.dockTile.contentView = tile }
            showing = true
            NSApp.dockTile.display()
        } else {
            if showing { NSApp.dockTile.contentView = nil; NSApp.dockTile.display(); showing = false }
            // 沒開視窗、也沒在搬，1 分鐘後關掉
            if !(window?.isVisible == true || window?.isMiniaturized == true) {
                idle += 1
                if idle >= 30 { NSApp.terminate(nil) }
            } else {
                idle = 0
            }
        }
    }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
