import AppKit

@main
struct StorageBarScanWorker {
    @MainActor
    static func main() {
        let app = NSApplication.shared
        let delegate = ScanWorkerDelegate()
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }
}
