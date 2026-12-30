import AppKit
import SwiftUI

struct ScanScopeButton: View {
    #if STORAGEBAR_LOCAL_QA
        @Environment(\.openWindow) private var openWindow
    #endif

    var body: some View {
        #if STORAGEBAR_LOCAL_QA
            Button("Scan Scope…") {
                openWindow(id: "scope")
                NSApp.activate()
            }
        #else
            if Bundle.main.bundleIdentifier == "me.neonwatty.storagebar" {
                Button("Scan Scope…") { Task { await launchEditor() } }
            }
        #endif
    }

    private func launchEditor() async {
        let url = Bundle.main.bundleURL.appending(path: "Contents/Helpers/StorageBarScope.app")
        let options = NSWorkspace.OpenConfiguration()
        options.allowsRunningApplicationSubstitution = false
        options.addsToRecentItems = false
        do {
            _ = try await NSWorkspace.shared.openApplication(at: url, configuration: options)
        } catch {
            NSApp.activate()
            NSAlert(error: error).runModal()
        }
    }
}
