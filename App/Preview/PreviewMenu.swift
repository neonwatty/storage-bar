import AppKit
import SwiftUI

struct PreviewMenu: View {
    @Environment(\.openWindow) private var openWindow

    let preview: CleanupPreview

    var body: some View {
        Text("580 GB available")
        scanStatus
        Divider()
        if preview.scenario.canReview {
            if preview.ready.isEmpty {
                Button("Show Held Items…", action: openReview)
            } else {
                Button("Review Cleanup… (\(preview.ready.count))", action: openReview)
            }
        }
        Button("Scan Now", action: preview.scan)
        Divider()
        Button("History", action: openHistory)
        Menu("Preview State") {
            ForEach(PreviewScenario.allCases) { scenario in
                Button(scenario.rawValue) { preview.select(scenario) }
            }
        }
        Divider()
        Button("Quit StorageBar", action: quit)
            .keyboardShortcut("q")
    }

    private var scanStatus: some View {
        Group {
            if !preview.scenario.canReview {
                Text(preview.scenario.message)
            } else if let date = preview.scanDate {
                Text("Scanned at \(date.formatted(date: .omitted, time: .shortened))")
            } else {
                Text("Sample report")
            }
        }
    }

    private func openReview() {
        preview.showReview()
        showWindow()
    }

    private func openHistory() {
        preview.showReceipt()
        showWindow()
    }

    private func showWindow() {
        openWindow(id: "cleanup")
        NSApp.activate()
    }

    private func quit() {
        NSApp.terminate(nil)
    }
}
