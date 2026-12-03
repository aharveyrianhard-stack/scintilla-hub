// One small app per box (TAPE, AI BUILD, MACRO ...), so macOS shows the box's own icon as THE icon of the alert, like the phone's Home Screen apps.
// Alan, 2 Dec 2026: "pretty much the same as it is on my phone ... that tape icon is the main one". Same binary in all ten; the Info.plist says which box.
// The main app (Scintilla) drops one JSON file per alert in this box's spool and opens this app. It posts, waits a moment, quits. It never takes focus.
// A click on an alert opens this app again; it hands the link to the main app's reader and quits.
import AppKit
import UserNotifications

let slug = Bundle.main.object(forInfoDictionaryKey: "ScintillaBox") as? String ?? "tape"
let home = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Scintilla/boxes/" + slug)
let spool = home.appendingPathComponent("spool"), statusFile = home.appendingPathComponent("status")
func note(_ s: String) {
  let p = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/scintilla-app.log"), line = Data((ISO8601DateFormatter().string(from: Date()) + " [\(slug)] " + s + "\n").utf8)
  if let h = try? FileHandle(forWritingTo: p) { h.seekToEndOfFile(); h.write(line); try? h.close() }
}
final class Box: NSObject, NSApplicationDelegate, UNUserNotificationCenterDelegate {
  let c = UNUserNotificationCenter.current(); var idleUntil = Date().addingTimeInterval(8); var asking = false
  func applicationWillFinishLaunching(_ n: Notification) { c.delegate = self }
  func applicationDidFinishLaunching(_ n: Notification) {
    try? FileManager.default.createDirectory(at: spool, withIntermediateDirectories: true)
    c.getNotificationSettings { s in DispatchQueue.main.async {
      if s.authorizationStatus == .notDetermined {
        self.asking = true; self.idleUntil = Date().addingTimeInterval(900)   // macOS keeps its question up; the answer comes back here
        self.c.requestAuthorization(options: [.alert]) { _, e in if let e = e { note("allow: " + e.localizedDescription) }; DispatchQueue.main.async { self.asking = false; self.idleUntil = Date().addingTimeInterval(6); self.writeStatus() } }
      }
      self.writeStatus()
    } }
    Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { _ in self.drain(); if Date() > self.idleUntil { NSApp.terminate(nil) } }
  }
  func writeStatus() { c.getNotificationSettings { s in try? "\(s.authorizationStatus.rawValue) \(s.alertStyle.rawValue)".write(to: statusFile, atomically: true, encoding: .utf8) } }
  func drain() {
    if asking { return }
    let files = ((try? FileManager.default.contentsOfDirectory(at: spool, includingPropertiesForKeys: nil)) ?? []).filter { $0.pathExtension == "json" }.sorted { $0.lastPathComponent < $1.lastPathComponent }
    for f in files {
      guard let d = try? Data(contentsOf: f) else { continue }
      try? FileManager.default.removeItem(at: f)
      guard let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: String], let id = j["id"] else { continue }
      let n = UNMutableNotificationContent(); n.title = j["title"] ?? ""; n.body = j["body"] ?? ""; n.threadIdentifier = slug; n.userInfo = ["url": j["url"] ?? "", "reader": j["reader"] ?? ""]
      c.add(UNNotificationRequest(identifier: "card-" + id, content: n, trigger: nil)) { e in note("post \(id)" + (e.map { " " + $0.localizedDescription } ?? "")) }
      idleUntil = max(idleUntil, Date().addingTimeInterval(8))
    }
    if !files.isEmpty { writeStatus(); tidy() }
  }
  // the newest 90 stay; older than a day and a half leaves
  func tidy() { c.getDeliveredNotifications { d in
    let s = d.sorted { $0.date > $1.date }; let drop = s.enumerated().filter { $0.offset >= 90 || Date().timeIntervalSince($0.element.date) > 36 * 3600 }.map { $0.element.request.identifier }
    if !drop.isEmpty { self.c.removeDeliveredNotifications(withIdentifiers: drop) }
  } }
  func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler h: @escaping (UNNotificationPresentationOptions) -> Void) { h([.banner, .list]) }
  func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler h: @escaping () -> Void) {
    let i = r.notification.request.content.userInfo; note("clicked " + r.notification.request.identifier)
    if let s = i["url"] as? String, !s.isEmpty {
      if NSRunningApplication.runningApplications(withBundleIdentifier: "com.scintilla.notify").isEmpty { if let u = URL(string: s) { NSWorkspace.shared.open(u) } }
      else { DistributedNotificationCenter.default().postNotificationName(.init("com.scintilla.notify.open"), object: nil, userInfo: ["url": s, "reader": i["reader"] as? String ?? ""], deliverImmediately: true) }
    }
    DispatchQueue.main.async { self.idleUntil = Date().addingTimeInterval(2) }; h()
  }
}
let app = NSApplication.shared; app.setActivationPolicy(.accessory)
let delegate = Box(); app.delegate = delegate; app.run()
