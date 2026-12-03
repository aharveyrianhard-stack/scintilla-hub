// Scintilla.app (1 Nov 2026, coordinator). The alerts on each Mac. Alan: "I get so many, and then I feel like I don't see like a stream of notifications coming in on the
// computers. I need the notifications coming everywhere ... if we can make that have the Scintilla logo or something like that, because it's ugly as shit."
// It reads the switchboard (public.notify_since2, 2.3 on; notify_since before) every ten seconds and turns each new row into a macOS notification with this logo.
// 2.0, 2 Nov. Alan: "these things, they take up too much screen. I think they have to disappear ... The phone ones are where they kind of like stay unless I clear them ... And they hide in the notification center. I think it's better."
// So a Mac alert is the phone's alert: the same words, a banner for a few seconds, then it waits in Notification Center until he clears it. A click opens the story in the reader. At night only level 3 goes there, as on the phone. The menu bar logo keeps the last ones.
// Level 2 keeps its soft sound and level 3 the louder one. Our own card below is only for a Mac that has not allowed notifications (macOS asks once): short, gone by itself, so an alert is never lost.
// 1.6, 1 Nov. Alan: "I haven't been receiving notifications even on the computer for a while. I've not seen anything." They had shown, measured on both Macs: eight silent seconds and gone, whoever was or was not looking.
// So the clock runs only while someone is at this Mac; with nobody touching it a card waits a little longer (1, 2 or 5 minutes by level).
// 1.9, 2 Nov. Alan: "I think we need to move our notifications ... they stay on top of what the notification center is. Or we move them somewhere else". Bottom right of every screen now, newest at the bottom, the stack growing up; macOS keeps the top right.
// 1.8, 2 Nov. Alan: "I don't think these notification cards kind of like go away. I have to close them." Watching a screen is not touching it, so the 3, 15 and 60 minute waits looked like cards that never leave. And a card that slid out from under a still pointer stayed marked as held.
// No Dock icon, never takes focus. Secrets live in ~/Library/Application Support/Scintilla/config.json (600), never in this file.
// 1.1, same day. Alan: "it is like pretty big. Can you kind of keep things sized to about what the notification center looks like?" The card is now the size of a macOS banner, on every screen.
// "I clicked on a news story. It takes me to the article in Google Chrome. Is there any way for it to happen inside of the app? ... that I can close easily ... I'm going to leave a scatter of links":
// a click opens the story in one reader window of our own, floating, closed by Esc or the X. It never takes the stage from what he is doing, and it holds one story at a time.
import AppKit
import WebKit
import CoreGraphics
import UserNotifications

let VERSION = "2.6"
let INK = NSColor(srgbRed: 0.91, green: 0.92, blue: 0.96, alpha: 1), DIM = NSColor(srgbRed: 0.60, green: 0.62, blue: 0.72, alpha: 1)
let CYAN = NSColor(srgbRed: 0, green: 0.83, blue: 1, alpha: 1), AMBER = NSColor(srgbRed: 0.98, green: 0.70, blue: 0.10, alpha: 1)
let BULL = NSColor(srgbRed: 0, green: 1, blue: 0.64, alpha: 1), BEAR = NSColor(srgbRed: 1, green: 0.27, blue: 0.42, alpha: 1)
let PANEL = NSColor(srgbRed: 0.04, green: 0.04, blue: 0.06, alpha: 0.97), EDGE = NSColor(srgbRed: 0.21, green: 0.21, blue: 0.31, alpha: 1)

struct Item: Decodable { let id: Int64; let age_s: Int; let level: Int; let kind: String; let ticker: String?; let title: String; let body: String?; let source: String?; let url: String?; let pct: Double?; var topic: String? = nil }   // topic: the box, from public.notify_topic (2.3)
struct Config: Decodable { let url: String; let anon: String; let token: String }

// The trefoil, from icon.svg: three arcs and a centre dot, drawn so it is crisp at any size
func trefoil(_ size: CGFloat, color: NSColor, tile: Bool, template: Bool = false) -> NSImage {
  let img = NSImage(size: NSSize(width: size, height: size), flipped: true) { rect in
    guard let c = NSGraphicsContext.current?.cgContext else { return false }
    let s = size / 96; c.scaleBy(x: s, y: s)
    if !tile && !template { c.translateBy(x: 48, y: 48); c.scaleBy(x: 1.45, y: 1.45); c.translateBy(x: -48, y: -48) }   // the mark alone fills its box
    if tile { c.setFillColor(NSColor(srgbRed: 0.04, green: 0.04, blue: 0.06, alpha: 1).cgColor); c.addPath(CGPath(roundedRect: CGRect(x: 0, y: 0, width: 96, height: 96), cornerWidth: 20, cornerHeight: 20, transform: nil)); c.fillPath() }
    c.setFillColor(color.cgColor); c.fillEllipse(in: CGRect(x: 44, y: 44, width: 8, height: 8))
    c.setLineWidth(template ? 7 : 5); c.setLineCap(.round)
    for (i, op) in [(0, 1.0), (1, 0.85), (2, 0.7)] {
      c.saveGState(); c.translateBy(x: 48, y: 48); c.rotate(by: CGFloat(i) * 2 * .pi / 3); c.translateBy(x: -48, y: -48)
      c.setStrokeColor(color.withAlphaComponent(template ? 1 : op).cgColor)
      c.addArc(center: CGPoint(x: 48, y: 43.42), radius: 22, startAngle: atan2(-15.62, -15.5), endAngle: atan2(-15.62, 15.5), clockwise: false); c.strokePath(); c.restoreGState()
    }
    return true
  }
  img.isTemplate = template
  return img
}

final class CardPanel: NSPanel { override var canBecomeKey: Bool { false }; override var canBecomeMain: Bool { false } }
final class ClearLabel: NSTextField { override func hitTest(_ point: NSPoint) -> NSView? { nil } }
func label(_ s: String, _ font: NSFont, _ color: NSColor, lines: Int = 1) -> ClearLabel {
  let l = ClearLabel(labelWithString: s); l.font = font; l.textColor = color; l.maximumNumberOfLines = lines
  l.lineBreakMode = lines == 1 ? .byTruncatingTail : .byWordWrapping; l.cell?.wraps = lines > 1; l.cell?.isScrollable = false; l.cell?.truncatesLastVisibleLine = true; l.drawsBackground = false
  return l
}
func ageText(_ s: Int) -> String { s < 60 ? "now" : s < 3600 ? "\(s / 60)m" : s < 86400 ? "\(s / 3600)h" : "\(s / 86400)d" }

// One card's picture. Height follows the text, up to three lines of headline.
final class CardView: NSView {
  let item: Item; let scale: CGFloat
  var onClick: (() -> Void)?; var onClose: (() -> Void)?; var onHover: ((Bool) -> Void)?
  private let close = NSButton()
  private(set) var wantedHeight: CGFloat = 0
  init(item: Item, width: CGFloat, scale: CGFloat) {
    self.item = item; self.scale = scale
    super.init(frame: NSRect(x: 0, y: 0, width: width, height: 100))
    wantsLayer = true; layer?.backgroundColor = PANEL.cgColor; layer?.cornerRadius = 13; layer?.borderWidth = 1; layer?.borderColor = EDGE.cgColor; layer?.masksToBounds = true
    let accent = item.level >= 3 ? AMBER : item.level == 2 ? CYAN : EDGE
    let pad: CGFloat = 10, logoSize: CGFloat = 30
    // no coloured stripe down the left edge. Alan, 1 Nov: "I have never liked these things where you put the cyan thing on the left side ... I fucking hate it". The name's colour says the level.
    // 1 Nov. Alan: "the weather alerts ... all of those things are going to go to the scintilla? Because that's not the idea." Weather and the Macs' restart warning are not Scintilla: no logo, their own mark and name.
    // 1 Nov: "those Urth ones should be Urth branded". Each family has its own mark and name.
    let isVolume = item.source == "Volume Pulse" || (item.title.range(of: #"^(scintilla\s*·\s*)?volume\b"#, options: [.regularExpression, .caseInsensitive]) != nil)
    let isUrth = item.kind == "urth", notScintilla = isUrth || item.kind == "system" || isVolume
    let urthImage = Bundle.main.image(forResource: "urth")
    let logo = NSImageView(image: isUrth ? (urthImage ?? NSImage()) : notScintilla ? (NSImage(systemSymbolName: isVolume ? "waveform.path.ecg" : "desktopcomputer", accessibilityDescription: nil) ?? NSImage()) : trefoil(logoSize, color: CYAN, tile: false)); logo.imageScaling = .scaleProportionallyUpOrDown; logo.contentTintColor = isVolume ? CYAN : DIM; logo.symbolConfiguration = .init(pointSize: 22, weight: .regular); logo.wantsLayer = true; if isUrth { logo.layer?.cornerRadius = 7; logo.layer?.masksToBounds = true }; addSubview(logo)
    let textX = pad + logoSize + 9, textW = width - textX - pad
    // the top line: name, the day's move, then where it came from and how old
    let urthGreen = NSColor(srgbRed: 0.55, green: 0.80, blue: 0.62, alpha: 1)
    let who = label((isUrth ? "URTH" : item.kind == "system" ? "THIS MAC" : isVolume ? "VOLUME" : item.ticker ?? (item.level >= 3 ? "SCINTILLA" : "MARKET")), .monospacedSystemFont(ofSize: 12, weight: .bold), isUrth ? urthGreen : isVolume ? CYAN : notScintilla ? DIM : accent == EDGE ? CYAN : accent)
    who.sizeToFit(); addSubview(who)
    var pctLabel: ClearLabel? = nil
    if let p = item.pct { let t = (p >= 0 ? "+" : "") + String(format: "%.1f%%", p); let l = label(t, .monospacedSystemFont(ofSize: 11.5, weight: .semibold), p >= 0 ? BULL : BEAR); l.sizeToFit(); addSubview(l); pctLabel = l }
    let meta = [item.source, ageText(item.age_s)].compactMap { ($0 ?? "").isEmpty ? nil : $0 }.joined(separator: " · ")
    let metaL = label(meta, .systemFont(ofSize: 10.5), DIM); metaL.alignment = .right; addSubview(metaL)
    let head = label(item.title, .systemFont(ofSize: 13, weight: .medium), INK, lines: 3); addSubview(head)
    let headH = head.cell!.cellSize(forBounds: NSRect(x: 0, y: 0, width: textW, height: 400)).height
    var bodyL: ClearLabel? = nil; var bodyH: CGFloat = 0
    if let b = item.body, !b.isEmpty { let l = label(b, .systemFont(ofSize: 12), DIM, lines: 2); addSubview(l); bodyL = l; bodyH = l.cell!.cellSize(forBounds: NSRect(x: 0, y: 0, width: textW, height: 400)).height + 1 }
    let topLineH: CGFloat = 16
    wantedHeight = max(logoSize + 2 * pad, pad + topLineH + 2 + headH + bodyH + pad - 1)
    let h = wantedHeight
    setFrameSize(NSSize(width: width, height: h))
    logo.frame = NSRect(x: pad, y: h - pad - logoSize, width: logoSize, height: logoSize)
    let topY = h - pad - topLineH + 1
    who.frame = NSRect(x: textX, y: topY, width: min(who.frame.width + 2, textW * 0.6), height: topLineH)
    var usedX = textX + who.frame.width + 6
    if let l = pctLabel { l.frame = NSRect(x: usedX, y: topY, width: l.frame.width + 2, height: topLineH); usedX += l.frame.width + 6 }
    metaL.frame = NSRect(x: usedX, y: topY - 1, width: max(0, textX + textW - usedX - 14), height: topLineH)
    head.frame = NSRect(x: textX, y: topY - 2 - headH, width: textW, height: headH)
    bodyL?.frame = NSRect(x: textX, y: topY - 3 - headH - bodyH + 1, width: textW, height: bodyH)
    close.title = "×"; close.isBordered = false; close.font = .systemFont(ofSize: 13); close.contentTintColor = DIM; close.target = self; close.action = #selector(closeTapped); close.isHidden = true
    close.frame = NSRect(x: width - 19, y: h - 20, width: 16, height: 16); addSubview(close)
    addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self, userInfo: nil))
  }
  required init?(coder: NSCoder) { fatalError() }
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
  override func mouseEntered(with event: NSEvent) { close.isHidden = false; layer?.borderColor = CYAN.cgColor; onHover?(true) }
  override func mouseExited(with event: NSEvent) { close.isHidden = true; layer?.borderColor = EDGE.cgColor; onHover?(false) }
  override func mouseUp(with event: NSEvent) { onClick?() }
  @objc func closeTapped() { onClose?() }
}

// ---- the reader: one floating window, one story at a time, closed by Esc or the X ----
final class ReaderPanel: NSPanel {
  override var canBecomeKey: Bool { true }; override var canBecomeMain: Bool { false }
  override func cancelOperation(_ sender: Any?) { Reader.shared.close() }
}
final class ReaderHeader: NSView { override var mouseDownCanMoveWindow: Bool { true } }
final class Reader: NSObject, WKNavigationDelegate, WKUIDelegate, NSWindowDelegate {
  static let shared = Reader()
  var panel: ReaderPanel?; var web: WKWebView?; var titleL: ClearLabel?; var current: URL?; var keepB: NSButton?
  var onLoaded: (() -> Void)?
  private var keys: Any?
  func open(_ url: URL, title: String, offscreen: Bool = false) {
    current = url
    if panel == nil { build(offscreen: offscreen) }
    titleL?.stringValue = title
    web?.load(URLRequest(url: url))
    panel?.makeKeyAndOrderFront(nil)   // a floating panel that never activates the app: Stage Manager keeps his stage, Esc still reaches it
  }
  private func build(offscreen: Bool) {
    let mouse = NSEvent.mouseLocation, sc = NSScreen.screens.first { $0.frame.contains(mouse) } ?? NSScreen.main ?? NSScreen.screens[0], vf = sc.visibleFrame
    let w = min(1000, vf.width * 0.72), h = vf.height * 0.88
    let rect = offscreen ? NSRect(x: -6000, y: 200, width: w, height: h) : NSRect(x: vf.midX - w / 2, y: vf.midY - h / 2, width: w, height: h)
    let p = ReaderPanel(contentRect: rect, styleMask: [.titled, .closable, .resizable, .nonactivatingPanel, .fullSizeContentView], backing: .buffered, defer: false)
    p.titleVisibility = .hidden; p.titlebarAppearsTransparent = true; p.level = .floating; p.hidesOnDeactivate = false; p.isReleasedWhenClosed = false; p.delegate = self; p.minSize = NSSize(width: 420, height: 320)
    p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .auxiliary, .ignoresCycle]; p.backgroundColor = NSColor(srgbRed: 0.04, green: 0.04, blue: 0.06, alpha: 1); p.animationBehavior = .none
    let root = NSView(frame: NSRect(origin: .zero, size: rect.size)); root.autoresizingMask = [.width, .height]; p.contentView = root
    let headH: CGFloat = 36
    let head = ReaderHeader(frame: NSRect(x: 0, y: rect.height - headH, width: rect.width, height: headH)); head.autoresizingMask = [.width, .minYMargin]; head.wantsLayer = true; head.layer?.backgroundColor = NSColor(srgbRed: 0.04, green: 0.04, blue: 0.06, alpha: 1).cgColor; root.addSubview(head)
    let logo = NSImageView(image: trefoil(22, color: CYAN, tile: false)); logo.frame = NSRect(x: 76, y: 7, width: 22, height: 22); head.addSubview(logo)
    let t = label("", .systemFont(ofSize: 12.5, weight: .medium), DIM); t.frame = NSRect(x: 104, y: 9, width: rect.width - 104 - 262, height: 18); t.autoresizingMask = [.width]; head.addSubview(t); titleL = t
    let closeB = NSButton(title: "Close  esc", target: self, action: #selector(closeTapped)); closeB.bezelStyle = .rounded; closeB.frame = NSRect(x: rect.width - 88, y: 5, width: 82, height: 26); closeB.autoresizingMask = [.minXMargin]; head.addSubview(closeB)
    let out = NSButton(title: "Browser ↗", target: self, action: #selector(toBrowser)); out.bezelStyle = .rounded; out.frame = NSRect(x: rect.width - 178, y: 5, width: 86, height: 26); out.autoresizingMask = [.minXMargin]; head.addSubview(out)
    // Alan: "a method by which I have ... I see a story and I push it to you guys or the system, and it's ingested"
    let keep = NSButton(title: "★ Keep", target: self, action: #selector(keepTapped)); keep.bezelStyle = .rounded; keep.frame = NSRect(x: rect.width - 252, y: 5, width: 70, height: 26); keep.autoresizingMask = [.minXMargin]; head.addSubview(keep); keepB = keep
    let cfg = WKWebViewConfiguration(); cfg.websiteDataStore = .default()   // a site he signs in to here stays signed in
    let v = WKWebView(frame: NSRect(x: 0, y: 0, width: rect.width, height: rect.height - headH), configuration: cfg); v.autoresizingMask = [.width, .height]; v.navigationDelegate = self; v.uiDelegate = self; v.allowsBackForwardNavigationGestures = true
    v.customUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"; root.addSubview(v)
    panel = p; web = v
    keys = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] e in if e.keyCode == 53 { self?.close(); return nil }; return e }
  }
  @objc func closeTapped() { close() }
  @objc func keepTapped() { if let u = web?.url ?? current { keepLink(u.absoluteString, title: web?.title); keepB?.title = "★ Kept"; keepB?.isEnabled = false } }
  @objc func toBrowser() { if let u = web?.url ?? current { NSWorkspace.shared.open(u) }; close() }
  func close() { panel?.close() }
  func windowWillClose(_ n: Notification) { web?.stopLoading(); web?.navigationDelegate = nil; web?.uiDelegate = nil; web?.removeFromSuperview(); web = nil; panel = nil; titleL = nil; if let k = keys { NSEvent.removeMonitor(k); keys = nil } }   // nothing stays in memory after a story
  func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? { if a.targetFrame == nil { w.load(a.request) }; return nil }   // a link that wants a new window stays in this one
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) { onLoaded?(); onLoaded = nil }
}

// ---- real X on the Station's X column. Alan, 29 Oct: "manual scroll no extension ... reload, refresh and scroll and yes change between lists ... if we can put my For You and the lists I have, that would be great, just like my X basically in Station".
// 1 Nov: "what ended up happening with that thing ... X-panel in the station instead of the one that auto-scrolled?" x.com refuses to load inside any web page (X-Frame-Options), so the Station cannot hold it. This app can: a window of its own, signed in once, sitting exactly on the column.
// The Station says where the column is and whether it can be seen (a playing video or charts-only covers it), a broadcast on the realtime channel station-x, about a tenth of a second (deck/index.html, xColumnSignal). Twice a second this app looks at the window list: anything else in front of the column and the panel steps away. It never takes focus from the Station.
let STATION_OWNER = "SCINTILLA Station"
final class XPanel: NSPanel { override var canBecomeKey: Bool { true }; override var canBecomeMain: Bool { false } }
final class XColumn: NSObject, WKNavigationDelegate, WKUIDelegate {
  private var urlWatch: NSKeyValueObservation?
  static let shared = XColumn()
  var on: Bool { get { UserDefaults.standard.object(forKey: "xColumn") as? Bool ?? true } set { UserDefaults.standard.set(newValue, forKey: "xColumn"); tick() } }
  private var textScale: Double { get { let v = UserDefaults.standard.double(forKey: "xText"); return v > 0 ? v : 1 } set { UserDefaults.standard.set(newValue, forKey: "xText") } }
  private var cfg: Config?; private var socket: URLSessionWebSocketTask?; private var panel: XPanel?; private var web: WKWebView?; private var popup: NSPanel?; private var shown = false; private var lastW: CGFloat = 0
  private struct Want { let show: Bool; let x, y, w, h, iw, ih, sw, sh: Double }
  private var want: Want?
  private var signInB: NSButton?; private var signInPanel: NSPanel?; private var signInTimer: Timer?; private var signedIn: Bool?
  func start(_ c: Config) { cfg = c; connect(); Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in self?.tick() }; Timer.scheduledTimer(withTimeInterval: 25, repeats: true) { [weak self] _ in self?.send(["topic": "phoenix", "event": "heartbeat", "payload": [String: Any](), "ref": "h"]) }; Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in self?.checkSignIn() } }
  // the channel
  private func connect() {
    guard let c = cfg, let u = URL(string: c.url.replacingOccurrences(of: "https://", with: "wss://") + "/realtime/v1/websocket?apikey=" + c.anon + "&vsn=1.0.0") else { return }
    let t = URLSession.shared.webSocketTask(with: u); socket = t; t.resume()
    send(["topic": "realtime:station-x", "event": "phx_join", "payload": ["config": ["broadcast": ["self": false], "presence": ["key": ""], "postgres_changes": [Any](), "private": false] as [String: Any], "access_token": c.anon] as [String: Any], "ref": "1", "join_ref": "1"])
    listen(t)
  }
  private func send(_ o: [String: Any]) { guard let t = socket, let d = try? JSONSerialization.data(withJSONObject: o), let s = String(data: d, encoding: .utf8) else { return }; t.send(.string(s)) { [weak self] e in if e != nil { DispatchQueue.main.async { self?.lost(t) } } } }
  private func lost(_ t: URLSessionWebSocketTask) { guard socket === t else { return }; socket = nil; t.cancel(); DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in self?.connect() } }
  private func listen(_ t: URLSessionWebSocketTask) {
    t.receive { [weak self] r in DispatchQueue.main.async {
      guard let self = self, self.socket === t else { return }
      switch r {
      case .failure: self.lost(t)
      case .success(let m):
        if case .string(let s) = m, let d = s.data(using: .utf8), let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any], o["event"] as? String == "broadcast", let p = o["payload"] as? [String: Any], let q = p["payload"] as? [String: Any] { self.heard(q) }
        self.listen(t)
      }
    } }
  }
  // both Macs hear every Station; this one takes only what fits its own Station window, on one of its own screens
  private func heard(_ q: [String: Any]) {
    func n(_ k: String) -> Double { (q[k] as? NSNumber)?.doubleValue ?? 0 }
    let w = Want(show: q["show"] as? Bool ?? false, x: n("x"), y: n("y"), w: n("w"), h: n("h"), iw: n("iw"), ih: n("ih"), sw: n("sw"), sh: n("sh"))
    guard let (_, k) = stationWindow(iw: w.iw, ih: w.ih, onScreenOnly: false) else { return }
    let fits = NSScreen.screens.contains { sc in let f = sc.frame; let same = { (a: CGFloat, b: Double) in abs(a - CGFloat(b)) <= 3 }; return (same(f.width, w.sw) && same(f.height, w.sh)) || (same(f.width, w.sw * Double(k)) && same(f.height, w.sh * Double(k))) }
    if fits { want = w; tick() }
  }
  private func windows(onScreenOnly: Bool) -> [[String: Any]] { (CGWindowListCopyWindowInfo(onScreenOnly ? [.optionOnScreenOnly, .excludeDesktopElements] : [.optionAll], kCGNullWindowID) as? [[String: Any]]) ?? [] }
  private func bounds(_ w: [String: Any]) -> CGRect { var r = CGRect.zero; if let b = w[kCGWindowBounds as String] { CGRectMakeWithDictionaryRepresentation(b as! CFDictionary, &r) }; return r }
  // the page counts in its own pixels; browser zoom (the iMac's Station runs at 75%) makes those bigger or smaller than screen points. The real window's width gives the scale.
  private func stationWindow(iw: Double, ih: Double, onScreenOnly: Bool) -> (CGRect, CGFloat)? {
    guard iw > 0 else { return nil }
    var best: (CGRect, CGFloat)? = nil
    for w in windows(onScreenOnly: onScreenOnly) where (w[kCGWindowOwnerName as String] as? String) == STATION_OWNER && (w[kCGWindowLayer as String] as? Int) == 0 {
      let b = bounds(w), k = b.width / CGFloat(iw), chrome = b.height - CGFloat(ih) * k
      if k > 0.3, k < 3, chrome >= -4, chrome <= 90, b.width * b.height > (best.map { $0.0.width * $0.0.height } ?? 0) { best = (b, k) }
    }
    return best
  }
  func tick() {
    guard on, let r = want, r.show, let (st, k) = stationWindow(iw: r.iw, ih: r.ih, onScreenOnly: true) else { hide(); return }
    let rect = CGRect(x: st.minX + CGFloat(r.x) * k, y: st.minY + (st.height - CGFloat(r.ih) * k) + CGFloat(r.y) * k, width: CGFloat(r.w) * k, height: CGFloat(r.h) * k).integral, me = Int(getpid())
    for w in windows(onScreenOnly: true) {
      guard (w[kCGWindowLayer as String] as? Int) == 0, (w[kCGWindowOwnerPID as String] as? Int) != me else { continue }
      let owner = w[kCGWindowOwnerName as String] as? String ?? ""
      if owner == "WindowManager" || owner == "Window Server" || owner == "Wallpaper" { continue }
      guard bounds(w).intersects(rect.insetBy(dx: 2, dy: 2)) else { continue }
      if owner == STATION_OWNER { show(rect) } else { hide() }
      return
    }
    hide()
  }
  private func hide() { if shown { panel?.orderOut(nil); shown = false } }
  private func show(_ rect: CGRect) {
    if panel == nil { build() }
    guard let p = panel else { return }
    let H = NSScreen.screens[0].frame.height, f = NSRect(x: rect.minX, y: H - rect.maxY, width: rect.width, height: rect.height)
    if p.frame != f { p.setFrame(f, display: true) }
    if rect.width != lastW { lastW = rect.width; applyZoom() }
    if !shown { p.orderFrontRegardless(); shown = true }
  }
  // 4 Nov, Alan: "make the fonts a little bit bigger". X fits a 320-wide page with nothing cut off (measured at columns of 192, 236 and 300), so the page is laid out for 320, not 380, and the posts' own text is set larger below.
  private func applyZoom() { web?.pageZoom = CGFloat(min(1, max(0.6, Double(lastW) / 320)) * textScale) }
  private func build() {
    let p = XPanel(contentRect: NSRect(x: 0, y: 0, width: 240, height: 600), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    p.level = .floating; p.hidesOnDeactivate = false; p.isReleasedWhenClosed = false; p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]; p.backgroundColor = NSColor(srgbRed: 0.04, green: 0.04, blue: 0.06, alpha: 1); p.animationBehavior = .none; p.hasShadow = false
    let root = NSView(frame: NSRect(x: 0, y: 0, width: 240, height: 600)); root.autoresizingMask = [.width, .height]; p.contentView = root
    let headH: CGFloat = 20
    let head = NSView(frame: NSRect(x: 0, y: 600 - headH, width: 240, height: headH)); head.autoresizingMask = [.width, .minYMargin]; head.wantsLayer = true; head.layer?.backgroundColor = NSColor(srgbRed: 0.04, green: 0.04, blue: 0.06, alpha: 1).cgColor; root.addSubview(head)
    var bx: CGFloat = 4
    for (title, tip, sel) in [("⌂", "For You", #selector(goHome)), ("≡", "Your lists", #selector(goLists)), ("↻", "Refresh", #selector(refresh)), ("–", "Smaller", #selector(smaller)), ("+", "Bigger", #selector(bigger))] as [(String, String, Selector)] {
      let b = NSButton(title: title, target: self, action: sel); b.isBordered = false; b.font = .systemFont(ofSize: 13); b.contentTintColor = DIM; b.toolTip = tip; b.frame = NSRect(x: bx, y: 1, width: 24, height: 18); head.addSubview(b); bx += 26
    }
    let si = NSButton(title: "Sign in", target: self, action: #selector(openSignIn)); si.isBordered = false; si.font = .systemFont(ofSize: 11, weight: .semibold); si.contentTintColor = NSColor(srgbRed: 0.2, green: 0.85, blue: 0.55, alpha: 1); si.toolTip = "This Mac is not signed in to X"; si.frame = NSRect(x: bx, y: 1, width: 48, height: 18); si.isHidden = true; head.addSubview(si); signInB = si
    let c = WKWebViewConfiguration(); c.websiteDataStore = .default(); c.mediaTypesRequiringUserActionForPlayback = .all
    c.userContentController.addUserScript(WKUserScript(source: "(function(){var a=function(){if(document.getElementById('sc-x'))return;var e=document.createElement('style');e.id='sc-x';e.textContent=\"[data-testid='tweetText'],[data-testid='tweetText'] span{font-size:17px !important;line-height:1.3 !important}\";(document.head||document.documentElement).appendChild(e)};a();document.addEventListener('DOMContentLoaded',a)})()", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    let v = WKWebView(frame: NSRect(x: 0, y: 0, width: 240, height: 600 - headH), configuration: c); v.autoresizingMask = [.width, .height]; v.navigationDelegate = self; v.uiDelegate = self; v.allowsBackForwardNavigationGestures = false; v.underPageBackgroundColor = NSColor(srgbRed: 0.04, green: 0.04, blue: 0.06, alpha: 1)
    v.customUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"; root.addSubview(v)
    panel = p; web = v; v.load(URLRequest(url: URL(string: "https://x.com/home")!))
    // 2.2: X changes pages inside itself (a post, back to the feed) without a page load; the address change goes in the log too
    urlWatch = v.observe(\.url, options: [.new]) { wv, _ in if let u = wv.url { note("x at: " + (u.host ?? "") + u.path) } }
  }
  @objc private func goHome() { web?.load(URLRequest(url: URL(string: "https://x.com/home")!)) }
  @objc private func goLists() { if let u = web?.url, let name = u.path.split(separator: "/").first, !["home", "i", "search", "explore", "notifications", "messages"].contains(String(name)) { web?.load(URLRequest(url: URL(string: "https://x.com/" + name + "/lists")!)) } else { web?.load(URLRequest(url: URL(string: "https://x.com/i/lists")!)) } }
  @objc private func refresh() { web?.reload() }
  @objc private func smaller() { textScale = max(0.6, textScale - 0.08); applyZoom() }
  @objc private func bigger() { textScale = min(1.6, textScale + 0.08); applyZoom() }
  // 4 Nov, Alan: "it makes me sign in all the time". Read that night: the MacBook's X sign-in had held since 3 Nov; the swipe back landed on the old sign-in page and only looked signed out. The iMac held no sign-in at all, and its column is too small to sign in on, so signing in gets a real window. Only the cookie's name is read, never its value; the log says when it changes, so the next sign-out names itself.
  private func checkSignIn() {
    guard let w = web else { return }
    w.configuration.websiteDataStore.httpCookieStore.getAllCookies { [weak self] all in
      guard let self = self else { return }
      let has = all.contains { $0.name == "auth_token" && ($0.domain.hasSuffix("x.com") || $0.domain.hasSuffix("twitter.com")) }
      if self.signedIn != has { let p = w.url?.path ?? ""; note("x " + (has ? "signed in" : "not signed in") + " at " + (p.contains("flow") || p.contains("login") || p.contains("logout") || p.contains("onboarding") ? p : "feed")); self.signedIn = has }
      self.signInB?.isHidden = has
      if has, let p = self.signInPanel { p.close(); self.signInPanel = nil; self.signInTimer?.invalidate(); self.signInTimer = nil; self.goHome() }
      else if self.signInPanel?.isVisible != true { self.signInTimer?.invalidate(); self.signInTimer = nil }
    }
  }
  @objc private func openSignIn() {
    if signInPanel == nil {
      let p = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 480, height: 700), styleMask: [.titled, .closable, .nonactivatingPanel], backing: .buffered, defer: false); p.level = .floating; p.title = "Sign in to X"; p.center(); p.isReleasedWhenClosed = false
      let c = WKWebViewConfiguration(); c.websiteDataStore = .default()
      let v = WKWebView(frame: p.contentView!.bounds, configuration: c); v.autoresizingMask = [.width, .height]; v.uiDelegate = self; v.customUserAgent = web?.customUserAgent; p.contentView!.addSubview(v); v.load(URLRequest(url: URL(string: "https://x.com/i/flow/login")!)); signInPanel = p
    }
    signInPanel?.makeKeyAndOrderFront(nil)
    if signInTimer == nil { signInTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in self?.checkSignIn() } }
  }
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
    guard w === web else { return }
    checkSignIn()
    DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in
      self?.web?.evaluateJavaScript("(function(){var t=document.querySelector('[data-testid=tweetText]');return 'page '+innerWidth+' wide '+document.scrollingElement.scrollWidth+' scroll, posts '+document.querySelectorAll('[data-testid=tweetText]').length+', text '+(t?getComputedStyle(t).fontSize:'none')})()") { r, _ in if let s = r as? String, let z = self?.web?.pageZoom { note("x view: " + s + ", zoom " + String(format: "%.2f", z)) } }
    }
  }
  private func isX(_ u: URL) -> Bool { let h = (u.host ?? "").lowercased(); return h == "x.com" || h.hasSuffix(".x.com") || h == "twitter.com" || h.hasSuffix(".twitter.com") }
  private func isSignIn(_ u: URL) -> Bool { let h = (u.host ?? "").lowercased(); return h.hasSuffix("google.com") || h.hasSuffix("apple.com") || h.hasSuffix("gstatic.com") }
  // a link out of X opens in the reader, so the column stays on X
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    // 2.2, 18 Nov. Alan: "it was like a browser. So it kind of like did back". Every page load in the column goes in the log with how it
    // started (link, back/forward, reload, other), so the next jump names itself. Swipe-back has been off here since 2.1.
    if w === web, a.targetFrame?.isMainFrame ?? true, let u = a.request.url {
      let how: String; switch a.navigationType { case .backForward: how = "back/forward"; case .linkActivated: how = "link"; case .reload: how = "reload"; case .formSubmitted: how = "form"; default: how = "other" }
      note("x load \(how): " + (u.host ?? "") + u.path)
    }
    if a.navigationType == .linkActivated, let u = a.request.url, !isX(u), !isSignIn(u) { Reader.shared.open(u, title: u.host ?? "X"); decisionHandler(.cancel); return }
    decisionHandler(.allow)
  }
  func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
    guard let u = a.request.url else { return nil }
    if isSignIn(u) {   // "Sign in with Google" needs a real little window that can talk back
      let p = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 500, height: 660), styleMask: [.titled, .closable, .nonactivatingPanel], backing: .buffered, defer: false); p.level = .floating; p.center(); p.isReleasedWhenClosed = false
      let v = WKWebView(frame: p.contentView!.bounds, configuration: c); v.autoresizingMask = [.width, .height]; v.uiDelegate = self; v.customUserAgent = w.customUserAgent; p.contentView!.addSubview(v); p.makeKeyAndOrderFront(nil); popup = p; return v
    }
    if isX(u) { w.load(a.request) } else { Reader.shared.open(u, title: u.host ?? "X") }
    return nil
  }
  func webViewDidClose(_ w: WKWebView) { if w !== web { popup?.close(); popup = nil } }
}

// a link into the brain: the worker reads it on its next pass (a video gets a full read, a story a note)
func keepLink(_ url: String, title: String?) {
  let path = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Scintilla/config.json")
  guard let c = (try? Data(contentsOf: path)).flatMap({ try? JSONDecoder().decode(Config.self, from: $0) }), let u = URL(string: c.url + "/rest/v1/rpc/brain_keep") else { return }
  var r = URLRequest(url: u, timeoutInterval: 20); r.httpMethod = "POST"; r.setValue(c.anon, forHTTPHeaderField: "apikey"); r.setValue("Bearer " + c.anon, forHTTPHeaderField: "Authorization"); r.setValue("application/json", forHTTPHeaderField: "Content-Type")
  r.httpBody = try? JSONSerialization.data(withJSONObject: ["p_url": url, "p_title": title ?? "", "p_device": Host.current().localizedName ?? "Mac"])
  URLSession.shared.dataTask(with: r).resume()
}

func note(_ s: String) {
  let p = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/scintilla-app.log"), line = Data((ISO8601DateFormatter().string(from: Date()) + " " + s + "\n").utf8)
  if let h = try? FileHandle(forWritingTo: p) { h.seekToEndOfFile(); h.write(line); try? h.close() } else { try? line.write(to: p) }
}
// the same two lines as the phone (notify-push, phoneLines): the name, the day's move and where it came from, then the headline and its second line
func alertLines(_ it: Item) -> (String, String) {
  let isVolume = it.source == "Volume Pulse" || (it.title.range(of: #"^(scintilla\s*·\s*)?volume\b"#, options: [.regularExpression, .caseInsensitive]) != nil)
  let who = it.kind == "urth" ? "URTH" : it.kind == "system" ? "THIS MAC" : isVolume ? "VOLUME" : it.ticker ?? (it.level >= 3 ? "SCINTILLA" : "MARKET")
  let pct = it.pct.map { ($0 >= 0 ? "+" : "") + String(format: "%.1f%%", $0) }, src = it.source ?? ""
  return ([who, pct].compactMap { $0 }.joined(separator: " ") + (src.isEmpty ? "" : " · " + src), (it.body ?? "").isEmpty ? it.title : it.title + "\n" + it.body!)
}

// ---- real macOS notifications: a banner, then Notification Center until he clears it ----
final class Banners: NSObject, UNUserNotificationCenterDelegate {
  static let shared = Banners()
  private(set) var allowed = false; private var delivered = 0; private var boxes = 0; private var said = ""; private var lastBoxes = ""; private var lastBoxesAt = Date.distantPast
  var state: String { allowed ? "nc \(delivered) boxes \(boxes)" : "cards" }   // goes up with the version, so both Macs can be read from the database
  func start() {
    let c = UNUserNotificationCenter.current(); c.delegate = self
    c.requestAuthorization(options: [.alert]) { [weak self] _, err in if let err = err { note("allow: " + err.localizedDescription) }; self?.refresh() }
    Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { [weak self] _ in self?.refresh() }
  }
  func refresh() {
    let c = UNUserNotificationCenter.current()
    c.getNotificationSettings { s in c.getDeliveredNotifications { d in DispatchQueue.main.async {
      self.allowed = s.authorizationStatus == .authorized || s.authorizationStatus == .provisional; self.delivered = d.count
      var per: [String: Int] = [:]; for n in d { per[n.request.content.threadIdentifier, default: 0] += 1 }; self.boxes = per.count
      let now = "status \(s.authorizationStatus.rawValue) banners \(s.alertStyle.rawValue)"; if now != self.said { self.said = now; note(now) }
      // what each box holds, at most every 10 minutes and only when it changed: the log shows the boxes without anyone opening Notification Center
      let line = per.sorted { $0.value > $1.value || ($0.value == $1.value && $0.key < $1.key) }.map { "\($0.key) \($0.value)" }.joined(separator: ", ")
      if line != self.lastBoxes, Date().timeIntervalSince(self.lastBoxesAt) >= 600 { self.lastBoxes = line; self.lastBoxesAt = Date(); note("boxes: " + (line.isEmpty ? "none" : line)) }
      if d.count > Banners.keep { self.makeRoom(for: []) {} }   // a burst the room-making missed
    } } }
  }
  // 2.3, 19 Nov. Alan, ~10:00 ET (relayed by the Dot-com session from the market-report session): "We wanted to separate them by like
  // topic and classify them so that they're on independent bubbles. Remember that?" 2.2 did split them by topic, measured that morning:
  // (1) nothing on screen named the box; (2) macOS keeps one list of 100 per app, not per box: 155 alerts since the 01:29 install, no box
  // above 68, and both Macs read "nc 100"; the busy boxes had already pushed the only Economy & earnings alert (WMT 07:11) out of the list;
  // (3) the market-report session's ANT watch alerts sat in Markets among ~50 news items.
  // So: the box comes from the database (public.notify_topic, changeable without a rebuild, because a rebuild empties his list), its name
  // is the subtitle of every alert, and before each post the app keeps the list at 96 by removing the OLDEST alert of the FULLEST box.
  // A quiet box (Economy & earnings, a few a day) is never pushed out by a busy one (press releases, ~140 a day).
  // 10:20 ET, his follow-up: "if we don't have to design it perfectly, just improve it a bit. I'll tell you how I feel about it." A few
  // broad boxes, not one per watcher: Markets & headlines, Press releases, Earnings, Fed & macro, Research, Video, Home, Urth, System.
  // The names live in the database only; when he asks for a change, replace public.notify_topic (no rebuild, his list stays).
  static let keep = 96, maxAge: TimeInterval = 36 * 3600
  // which alerts leave so that `incoming` new ones fit under `keep`: first anything older than a day and a half (so a box that was renamed
  // or retired empties itself), then always the oldest of the box holding the most (new ones included in the count)
  static func pickDrops(_ have: [(id: String, box: String, date: Date)], incoming: [String], keep: Int, now: Date = Date()) -> [String] {
    var excess = have.count + incoming.count - keep
    if excess <= 0 { return [] }
    var drops: [String] = []
    for s in have.filter({ now.timeIntervalSince($0.date) > maxAge }).sorted(by: { $0.date < $1.date }) where excess > 0 { drops.append(s.id); excess -= 1 }
    if excess <= 0 { return drops }
    // 2.4, 19 Nov 18:30 ET. Alan (relayed): the 100-alert limit - "if it is [the cause], keep newest, drop oldest". The list keeps the
    // NEWEST alerts: the oldest one goes, whatever its box (2.3 took the oldest of the fullest box). `incoming` stays in the signature.
    let gone = Set(drops)
    for h in have.filter({ !gone.contains($0.id) }).sorted(by: { $0.date < $1.date }) where excess > 0 { drops.append(h.id); excess -= 1 }
    return drops
  }
  func makeRoom(for incoming: [String], then go: @escaping () -> Void) {
    UNUserNotificationCenter.current().getDeliveredNotifications { d in
      let have = d.map { (id: $0.request.identifier, box: $0.request.content.threadIdentifier, date: $0.date) }
      let drops = Banners.pickDrops(have, incoming: incoming, keep: Banners.keep)
      if !drops.isEmpty { UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: drops) }
      DispatchQueue.main.async {
        if !drops.isEmpty {
          var per: [String: Int] = [:]; let byId = Dictionary(have.map { ($0.id, $0.box) }, uniquingKeysWith: { a, _ in a })
          for id in drops { per[byId[id] ?? "?", default: 0] += 1 }
          note("room: " + per.sorted { $0.key < $1.key }.map { "\($0.key) -\($0.value)" }.joined(separator: ", ") + " (had \(d.count), \(incoming.count) new)")
        }
        go()
      }
    }
  }
  // 2.2, 18 Nov. Alan (relayed by the market-research session): notifications grouped "as if they were separate apps by topic", the
  // single stream is too many to parse. macOS stacks one thread's notifications together in Notification Center: each topic its own
  // box. The words stay the phone's (same lines everywhere); only the grouping is new.
  // Same day, the same session: an "Economy & earnings" box too ("Fed minutes, CPI, earnings dates"). That box holds the scheduled
  // events: our earnings reports and transcripts, and any alert that names a release. Macro news stays with the market news.
  // Press releases get a box of their own: about 140 a day, the biggest stream; on 18 Nov the 14:00 Fed minutes alert went to both
  // Macs and the phone but sat in one list among about 100 alerts that hour, mostly press releases, and he never saw it.
  // the database's box (notify_since2); 2.2's own rules below only if the database sent none
  static func box(_ it: Item) -> String { if let t = it.topic, !t.isEmpty { return t }; return topic(it) }
  static func topic(_ it: Item) -> String {
    let k = it.kind.lowercased(), s = (it.source ?? "").lowercased()
    if k == "urth" { return "Urth" }
    if k == "system" || k == "ops" { return "System" }
    if k == "home" || k == "lights" || s.contains("hue") || s.contains("lights") { return "Lights & home" }
    if ["actual", "transcript", "earnings", "econ", "calendar"].contains(k) || s == "economy" || s == "earnings" { return "Economy & earnings" }
    if k == "alert", it.title.range(of: #"\b(fomc|fed minutes|minutes are out|rate decision|cpi|ppi|pce|payrolls|jobs report|nonfarm|jobless claims|gdp|retail sales|ism|earnings)\b"#, options: [.regularExpression, .caseInsensitive]) != nil { return "Economy & earnings" }
    if k == "research" { return "Research" }
    if k == "video" { return "Video" }
    if s == "volume pulse" || it.title.lowercased().hasPrefix("volume") { return "Volume" }
    if k == "press" { return "Press releases" }
    return "Markets"
  }
  // the database's box name ("🟣 AI BUILD") to its icon file
  static func slug(_ box: String, kind: String) -> String {
    if kind == "urth" { return "urth" }
    let b = box.uppercased()
    for (w, f) in [("TAPE", "tape"), ("AI BUILD", "ai"), ("MACRO", "macro"), ("EARNINGS", "earnings"), ("ASIA", "world"), ("FLASH", "flash"), ("RESEARCH", "research"), ("PRESS", "press"), ("URTH", "urth"), ("HOME", "home"), ("VIDEO", "research"), ("MARKETS", "tape"), ("VOLUME", "tape"), ("SYSTEM", "home")] where b.contains(w) { return f }
    return "tape"
  }
  func post(_ it: Item) {
    let n = UNMutableNotificationContent(); (n.title, n.body) = alertLines(it)
    let box = Banners.box(it)
    let slug = Banners.slug(box, kind: it.kind), reader = [it.ticker, it.source].compactMap { $0 }.joined(separator: " · ")
    // 2.6, 2 Dec. Alan: "pretty much the same as it is on my phone ... that tape icon is the main one ... the emojis are garbage". Each box is its own
    // small app (boxapps/), so its icon is THE icon and nothing else is on the alert. Until he has allowed a box on this Mac, its alerts still come from here.
    if BoxApps.send(slug, id: it.id, title: n.title, body: n.body, url: it.url ?? "", reader: reader) { note("post \(it.id) \(box) -> \(slug) app"); return }
    let plain = box.filter { $0.isASCII || $0 == "·" }.trimmingCharacters(in: .whitespaces)   // no emoji
    n.threadIdentifier = box; n.subtitle = plain; n.summaryArgument = plain   // 2.3: the box is named on every alert (the subtitle line)
    note("post \(it.id) \(box)")
    n.userInfo = ["url": it.url ?? "", "reader": reader]
    // 1 Nov: "those Urth ones should be Urth branded". Their mark comes along; macOS moves the file it is given, so it gets a copy.
    // 2.5, 2 Dec. Alan: the Mac notifications "they're not branded, they're not categorized with our icons ... the same as we have on the phone". Every alert
    // now carries its box's neon icon (the same ten as the phone's Home Screen apps) on the right of the banner and in Notification Center.
    // macOS keeps one app icon on the left (the Scintilla logo); ten separate logos there would need ten apps and ten Allow clicks per Mac.
    if let p = Bundle.main.url(forResource: "box-" + slug, withExtension: "png") ?? (it.kind == "urth" ? Bundle.main.url(forResource: "urth", withExtension: "png") : nil) {
      let t = FileManager.default.temporaryDirectory.appendingPathComponent("\(slug)-\(it.id).png"); try? FileManager.default.copyItem(at: p, to: t)
      do { n.attachments = [try UNNotificationAttachment(identifier: slug, url: t, options: nil)] } catch { note("icon \(it.id) \(slug): " + error.localizedDescription) }
    }
    UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "card-\(it.id)", content: n, trigger: nil)) { if let e = $0 { note("post \(it.id): " + e.localizedDescription) } }
  }
  func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler h: @escaping (UNNotificationPresentationOptions) -> Void) { h([.banner, .list]) }
  func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler h: @escaping () -> Void) {
    let i = r.notification.request.content.userInfo; note("clicked " + r.notification.request.identifier)
    DispatchQueue.main.async { if let s = i["url"] as? String, let u = URL(string: s) { Reader.shared.open(u, title: i["reader"] as? String ?? "") }; h() }
  }
}

// ---- the ten box apps: ~/Library/Application Support/Scintilla/boxes/TAPE.app ... each shows its own icon ----
enum BoxApps {
  static let dir = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Scintilla/boxes")
  static let names = ["tape": "TAPE", "ai": "AI BUILD", "macro": "MACRO", "earnings": "EARNINGS", "world": "ASIA · EU", "flash": "FLASH", "research": "RESEARCH", "press": "PRESS", "home": "HOME", "urth": "URTH"]
  static func app(_ slug: String) -> URL? { guard let n = names[slug] else { return nil }; let u = dir.appendingPathComponent(n + ".app"); return FileManager.default.fileExists(atPath: u.path) ? u : nil }
  static func open(_ u: URL) { let c = NSWorkspace.OpenConfiguration(); c.activates = false; c.addsToRecentItems = false; c.promptsUserIfNeeded = false; NSWorkspace.shared.openApplication(at: u, configuration: c) { _, e in if let e = e { note("box app: " + e.localizedDescription) } } }
  // the box app wrote "2 ..." once he allowed it; anything else: it is opened so it can ask or re-read its permission, and the caller posts the alert itself
  static func send(_ slug: String, id: Int64, title: String, body: String, url: String, reader: String) -> Bool {
    guard let u = app(slug) else { return false }
    let st = (try? String(contentsOf: dir.appendingPathComponent(slug + "/status"), encoding: .utf8)) ?? ""
    if !st.hasPrefix("2 ") || st.hasSuffix(" 0") { open(u); return false }
    let sp = dir.appendingPathComponent(slug + "/spool"), f = sp.appendingPathComponent(String(format: "%012lld.json", id))
    try? FileManager.default.createDirectory(at: sp, withIntermediateDirectories: true)
    guard let d = try? JSONSerialization.data(withJSONObject: ["id": String(id), "title": title, "body": body, "url": url, "reader": reader]), (try? d.write(to: f, options: .atomic)) != nil else { return false }
    open(u)
    // it may have been quitting at that very moment: look again, twice
    for t in [4.0, 15.0] { DispatchQueue.main.asyncAfter(deadline: .now() + t) { if FileManager.default.fileExists(atPath: f.path) { open(u) } } }
    return true
  }
  static func listen() {
    DistributedNotificationCenter.default().addObserver(forName: .init("com.scintilla.notify.open"), object: nil, queue: .main) { n in
      if let s = n.userInfo?["url"] as? String, let u = URL(string: s), ["http", "https"].contains(u.scheme?.lowercased() ?? "") { Reader.shared.open(u, title: n.userInfo?["reader"] as? String ?? "") }
    }
  }
}

// One card, on every screen: only on a Mac that has not allowed notifications
final class Card {
  let item: Item; var panels: [(NSScreen, CardPanel, CardView)] = []; var left: Int
  init(item: Item) { self.item = item; left = item.level >= 3 ? 20 : item.level == 2 ? 12 : 8 }
}

final class App: NSObject, NSApplicationDelegate, NSMenuDelegate {
  var cfg: Config?; var status: NSStatusItem!; var lastId: Int64 = 0; var cards: [Card] = []; var recent: [Item] = []; var booted = false; var busy = false
  var pausedUntil: Date? { get { UserDefaults.standard.object(forKey: "pausedUntil") as? Date } set { UserDefaults.standard.set(newValue, forKey: "pausedUntil") } }
  var minLevel: Int { get { max(1, UserDefaults.standard.integer(forKey: "minLevel")) } set { UserDefaults.standard.set(newValue, forKey: "minLevel") } }
  let maxOnScreen = 4, showIfYoungerThan = 900
  var lastOK = Date()
  var rpc = "notify_since2"   // 2.3: carries each alert's box; if it is ever gone (a rollback), the old door still works

  func applicationWillFinishLaunching(_ n: Notification) { Banners.shared.start() }   // macOS wants its listener in place before launch ends, or the click that started the app is lost
  func applicationDidFinishLaunching(_ n: Notification) {
    status = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    status.button?.image = trefoil(18, color: .black, tile: false, template: true); status.button?.toolTip = "SCINTILLA notifications"
    let m = NSMenu(); m.delegate = self; status.menu = m
    let url = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Scintilla/config.json")
    cfg = (try? Data(contentsOf: url)).flatMap { try? JSONDecoder().decode(Config.self, from: $0) }
    lastId = Int64(UserDefaults.standard.integer(forKey: "lastId"))
    Timer.scheduledTimer(withTimeInterval: 10, repeats: true) { [weak self] _ in self?.poll() }
    Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.tickCards() }
    poll()
    BoxApps.listen()
    if let c = cfg { XColumn.shared.start(c) }
    NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in self?.rebuildPanels() }
  }

  // ---- reading the switchboard ----
  func poll() {
    guard let c = cfg, !busy, let u = URL(string: c.url + "/rest/v1/rpc/" + rpc) else { return }
    busy = true
    var r = URLRequest(url: u, timeoutInterval: 20); r.httpMethod = "POST"
    r.setValue(c.anon, forHTTPHeaderField: "apikey"); r.setValue("Bearer " + c.anon, forHTTPHeaderField: "Authorization"); r.setValue("application/json", forHTTPHeaderField: "Content-Type")
    r.httpBody = try? JSONSerialization.data(withJSONObject: ["p_token": c.token, "p_after": lastId, "p_limit": lastId == 0 ? 20 : 60, "p_version": VERSION + " " + Banners.shared.state])
    URLSession.shared.dataTask(with: r) { [weak self] data, resp, err in
      let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
      let items = code == 200 ? data.flatMap { try? JSONDecoder().decode([Item].self, from: $0) } : nil
      DispatchQueue.main.async {
        if code == 404, self?.rpc == "notify_since2" { self?.rpc = "notify_since"; note("notify_since2 missing (404): reading notify_since, boxes by the app's own rules") }
        self?.busy = false; self?.heard(items)
      }
    }.resume()
  }
  func heard(_ items: [Item]?) {
    guard let items = items else { status.button?.alphaValue = Date().timeIntervalSince(lastOK) > 300 ? 0.35 : 1; return }
    lastOK = Date(); status.button?.alphaValue = 1
    var fresh: [Item] = []
    for it in items {
      lastId = max(lastId, it.id)
      recent.insert(it, at: 0)
      // a Mac that slept does not get a flood: only what is fresh becomes a card; the rest waits in the menu
      if booted, it.age_s <= showIfYoungerThan, it.level >= minLevel, !(pausedUntil.map { $0 > Date() } ?? false) { fresh.append(it) }
    }
    if recent.count > 40 { recent.removeLast(recent.count - 40) }
    UserDefaults.standard.set(Int(lastId), forKey: "lastId")
    booted = true
    // 2.3: room first (the oldest of the fullest box leaves), then the new alerts, so macOS never drops one of a quiet box by itself
    let night = nightNow()
    let posting = Banners.shared.allowed ? fresh.filter { !night || $0.level >= 3 }.map { Banners.box($0) } : []
    if posting.isEmpty { fresh.forEach { show($0) } } else { Banners.shared.makeRoom(for: posting) { [weak self] in fresh.forEach { self?.show($0) } } }
  }

  // ---- the cards ----
  func nightNow() -> Bool { var cal = Calendar(identifier: .gregorian); cal.timeZone = TimeZone(identifier: "America/New_York")!; let c = cal.dateComponents([.hour, .minute], from: Date()); let m = (c.hour ?? 12) * 60 + (c.minute ?? 0); return m >= 22 * 60 || m < 6 * 60 + 30 }
  func show(_ it: Item) {
    if !nightNow() { if it.level >= 3 { NSSound(named: "Glass")?.play() } else if it.level == 2 { let s = NSSound(named: "Tink"); s?.volume = 0.5; s?.play() } }
    if Banners.shared.allowed { if !nightNow() || it.level >= 3 { Banners.shared.post(it) }; return }   // at night the phone gets level 3 only, and the rest stay in the list: the same here
    let card = Card(item: it); cards.insert(card, at: 0); build(card)
    while cards.count > maxOnScreen { drop(cards.last!) }
    layout(animated: true)
  }
  func tickCards() {
    if cards.isEmpty { return }
    let mouse = NSEvent.mouseLocation; var changed = false
    for card in cards {
      if card.panels.contains(where: { $0.1.frame.contains(mouse) }) { continue }   // the pointer really is on it, read from the screen: a card that moved away from a still pointer never hears it left
      card.left -= 1; if card.left <= 0 { drop(card); changed = true }
    }
    if changed { layout(animated: true) }
  }
  func build(_ card: Card) {
    for sc in NSScreen.screens {
      let width: CGFloat = 360
      let v = CardView(item: card.item, width: width, scale: 1)
      let p = CardPanel(contentRect: NSRect(x: sc.visibleFrame.maxX + 10, y: sc.visibleFrame.minY + 8, width: width, height: v.wantedHeight), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
      p.level = .statusBar; p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]; p.hidesOnDeactivate = false; p.isOpaque = false; p.backgroundColor = .clear; p.hasShadow = true; p.isMovable = false; p.animationBehavior = .none; p.contentView = v
      v.onClick = { [weak self, weak card] in guard let self = self, let card = card else { return }; if let s = card.item.url, let u = URL(string: s) { Reader.shared.open(u, title: [card.item.ticker, card.item.source].compactMap { $0 }.joined(separator: " · ")) }; self.drop(card); self.layout(animated: true) }
      v.onClose = { [weak self, weak card] in guard let self = self, let card = card else { return }; self.drop(card); self.layout(animated: true) }
      v.onHover = { [weak card] on in guard let card = card else { return }; if !on { card.left = max(card.left, 5) } }
      p.orderFrontRegardless(); card.panels.append((sc, p, v))
    }
  }
  func drop(_ card: Card) { for (_, p, _) in card.panels { p.orderOut(nil); p.close() }; card.panels = []; cards.removeAll { $0 === card } }
  func layout(animated: Bool) {
    for sc in NSScreen.screens {
      let vf = sc.visibleFrame; var y = vf.minY + 8
      for card in cards { guard let e = card.panels.first(where: { $0.0 == sc }) else { continue }
        let h = e.2.wantedHeight, w = e.2.frame.width
        let f = NSRect(x: vf.maxX - w - 8, y: y, width: w, height: h); y += h + 6
        if animated { NSAnimationContext.runAnimationGroup { $0.duration = 0.16; e.1.animator().setFrame(f, display: true) } } else { e.1.setFrame(f, display: true) }
      }
    }
  }
  func rebuildPanels() { for c in cards { for (_, p, _) in c.panels { p.orderOut(nil); p.close() }; c.panels = []; build(c) }; layout(animated: false) }

  // ---- the menu bar logo ----
  func menuNeedsUpdate(_ menu: NSMenu) {
    menu.removeAllItems()
    let paused = pausedUntil.map { $0 > Date() } ?? false
    let head = NSMenuItem(title: paused ? "SCINTILLA · paused" : "SCINTILLA · on", action: nil, keyEquivalent: ""); head.isEnabled = false; menu.addItem(head)
    if !Banners.shared.allowed { let mi = NSMenuItem(title: "Turn on Mac notifications…", action: #selector(openNotifications), keyEquivalent: ""); mi.target = self; menu.addItem(mi) }
    for it in recent.prefix(12) {
      let name = it.ticker.map { $0 + " · " } ?? ""; var t = name + it.title; if t.count > 76 { t = String(t.prefix(75)) + "…" }
      let mi = NSMenuItem(title: t, action: #selector(openRecent(_:)), keyEquivalent: ""); mi.target = self; mi.representedObject = it.url; mi.isEnabled = it.url != nil; menu.addItem(mi)
    }
    menu.addItem(.separator())
    for (t, lv) in [("Show everything", 1), ("Show my names and alerts", 2), ("Show alerts only", 3)] { let mi = NSMenuItem(title: t, action: #selector(setLevel(_:)), keyEquivalent: ""); mi.target = self; mi.tag = lv; mi.state = minLevel == lv ? .on : .off; menu.addItem(mi) }
    menu.addItem(.separator())
    let keep = NSMenuItem(title: "Keep the link I copied", action: #selector(keepCopied), keyEquivalent: ""); keep.target = self; menu.addItem(keep)
    let all = NSMenuItem(title: "See the last two days", action: #selector(seeAll), keyEquivalent: ""); all.target = self; menu.addItem(all)
    let pause = NSMenuItem(title: paused ? "Resume now" : "Pause for an hour", action: #selector(togglePause), keyEquivalent: ""); pause.target = self; menu.addItem(pause)
    let xc = NSMenuItem(title: "X on the Station's column", action: #selector(toggleX), keyEquivalent: ""); xc.target = self; xc.state = XColumn.shared.on ? .on : .off; menu.addItem(xc)
    let quit = NSMenuItem(title: "Quit until the next login", action: #selector(quit), keyEquivalent: ""); quit.target = self; menu.addItem(quit)
  }
  @objc func openRecent(_ s: NSMenuItem) { if let t = s.representedObject as? String, let u = URL(string: t) { Reader.shared.open(u, title: s.title) } }
  @objc func openNotifications() { if let u = URL(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=com.scintilla.notify") { NSWorkspace.shared.open(u) } }
  @objc func setLevel(_ s: NSMenuItem) { minLevel = s.tag }
  @objc func keepCopied() { if let t = NSPasteboard.general.string(forType: .string)?.trimmingCharacters(in: .whitespacesAndNewlines), t.lowercased().hasPrefix("http") { keepLink(t, title: nil) } }
  @objc func seeAll() { if let u = URL(string: "https://station.scintillahub.ai/notify/") { Reader.shared.open(u, title: "The last two days") } }
  @objc func togglePause() { pausedUntil = (pausedUntil.map { $0 > Date() } ?? false) ? nil : Date().addingTimeInterval(3600) }
  @objc func toggleX() { XColumn.shared.on.toggle() }
  @objc func quit() { NSApp.terminate(nil) }
}

// ---- for pictures: draw sample cards to a PNG with the app's own code ----
func renderSamples(_ path: String) {
  let samples: [Item] = [
    Item(id: 1, age_s: 20, level: 2, kind: "news", ticker: "MU", title: "Micron prices $3 billion of senior notes as memory contract prices keep rising", body: nil, source: "Reuters", url: nil, pct: -3.4),
    Item(id: 2, age_s: 50, level: 3, kind: "actual", ticker: "NVDA", title: "NVDA reported: EPS 1.24 vs 1.11 expected", body: "Beat by 11.7% · revenue 71.20B", source: "SCINTILLA", url: nil, pct: 4.2),
    Item(id: 5, age_s: 30, level: 2, kind: "urth", ticker: nil, title: "Rain Tuesday from 2 PM in Coral Gables: move the afternoon crews to morning", body: "0.6 in expected, wind 18 mph", source: "Urth weather", url: nil, pct: nil),
    Item(id: 6, age_s: 40, level: 2, kind: "news", ticker: "SNDK", title: "Sandisk downgraded to Hold from Buy at Rosenblatt", body: nil, source: "Ratings", url: nil, pct: nil),
    Item(id: 7, age_s: 45, level: 2, kind: "news", ticker: "AI READ", title: "Chips and AI infrastructure broke hard Friday while money rotated into energy, staples and utilities", body: nil, source: "Weekly", url: nil, pct: nil),
    Item(id: 3, age_s: 70, level: 1, kind: "macro", ticker: nil, title: "OPEC, Allies Keep Output Steady While Gulf Shipping Remains Under Threat", body: nil, source: "WSJ", url: nil, pct: nil),
    Item(id: 4, age_s: 95, level: 3, kind: "research", ticker: nil, title: "Catch-down gauge: stage 1 to 2", body: "S&P 3.3% off its closing high: the index is starting to follow.", source: "Research", url: nil, pct: nil),
  ]
  let width: CGFloat = 360, gap: CGFloat = 8
  let views = samples.map { CardView(item: $0, width: width, scale: 1) }
  let total = views.reduce(gap) { $0 + $1.wantedHeight + gap }
  let host = NSView(frame: NSRect(x: 0, y: 0, width: width + 2 * gap, height: total)); host.wantsLayer = true; host.layer?.backgroundColor = NSColor(srgbRed: 0.09, green: 0.1, blue: 0.14, alpha: 1).cgColor
  var y = total - gap; for v in views { y -= v.wantedHeight; v.setFrameOrigin(NSPoint(x: gap, y: y)); host.addSubview(v); y -= gap }
  guard let rep = host.bitmapImageRepForCachingDisplay(in: host.bounds) else { return }
  host.cacheDisplay(in: host.bounds, to: rep)
  try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: path))
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
if CommandLine.arguments.count >= 3, CommandLine.arguments[1] == "--render" { renderSamples(CommandLine.arguments[2]); exit(0) }
// for tests: the reader alone, off the screen unless asked, for a set number of seconds
if CommandLine.arguments.count >= 3, CommandLine.arguments[1] == "--reader", let u = URL(string: CommandLine.arguments[2]) {
  let on = CommandLine.arguments.contains("--onscreen"), secs = Double(CommandLine.arguments.last ?? "") ?? 8
  DispatchQueue.main.async { Reader.shared.onLoaded = { print("loaded", Reader.shared.web?.url?.absoluteString.prefix(80) ?? "") }; Reader.shared.open(u, title: "TEST · reader", offscreen: !on); print("window", Reader.shared.panel?.windowNumber ?? 0) }
  DispatchQueue.main.asyncAfter(deadline: .now() + secs) { exit(0) }
  app.run()
}
let others = NSRunningApplication.runningApplications(withBundleIdentifier: Bundle.main.bundleIdentifier ?? "com.scintilla.notify").filter { $0 != NSRunningApplication.current }
if !others.isEmpty { exit(0) }
let delegate = App(); app.delegate = delegate; app.run()
