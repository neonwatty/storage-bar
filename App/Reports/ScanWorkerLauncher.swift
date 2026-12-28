import AppKit

@MainActor
enum ScanWorkerLauncher {
    static var isRunning: Bool {
        NSRunningApplication.runningApplications(withBundleIdentifier: "me.neonwatty.storagebar.scanworker")
            .contains { !$0.isTerminated }
    }

    static func start() async throws -> NSRunningApplication {
        let worker = Bundle.main.bundleURL.appending(path: "Contents/Helpers/StorageBarScanWorker.app")
        let configuration = NSWorkspace.OpenConfiguration()
        configuration.activates = false
        configuration.addsToRecentItems = false
        configuration.allowsRunningApplicationSubstitution = false
        return try await NSWorkspace.shared.openApplication(at: worker, configuration: configuration)
    }
}
