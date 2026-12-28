import AppKit

final class ScanWorkerDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        Task.detached(priority: .utility) {
            _ = try? ManualScanJob(paths: .managed).run()
            await MainActor.run { NSApplication.shared.terminate(nil) }
        }
    }
}
