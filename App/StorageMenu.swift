import AppKit
import SwiftUI

struct StorageMenu: View {
    @Environment(\.openWindow) private var openWindow
    @Binding var showsSample: Bool

    let reports: LiveStorageReports
    let preview: CleanupPreview

    var body: some View {
        if showsSample {
            Text("Sample report")
            Button("Review Cleanup…", action: openSampleReview)
            Button("Sample History", action: openHistory)
            Button("Show Daily Report", action: openReport)
        } else {
            if let freeBytes = reports.report?.disk?.freeBytes {
                Text("\(freeBytes.formatted(.byteCount(style: .file))) available")
            }
            if let progress = reports.manualScanMessage {
                Text(progress)
            } else if let warning = reports.warning {
                Text(warning)
            } else if let observedAt = reports.report?.observedAt {
                Text("Scanned \(observedAt.formatted(date: .abbreviated, time: .shortened))")
            }
            Divider()
            Button(reports.hasFolder ? "Review Cleanup…" : "Connect Daily Reports…", action: showWindow)
            if reports.supportsManualScan {
                Button("Scan Now", action: scanNow)
                    .disabled(reports.isScanning)
            }
            if reports.hasFolder {
                Button("Reload Report", action: reload)
                    .disabled(reports.isReading)
            }
        }
        Divider()
        Menu("Sample Data") {
            ForEach(PreviewScenario.allCases) { scenario in
                Button(scenario.rawValue) { openSample(scenario) }
            }
        }
        Button("Quit StorageBar", action: quit)
            .keyboardShortcut("q")
    }

    private func openReport() {
        showsSample = false
        showWindow()
    }

    private func openSample(_ scenario: PreviewScenario) {
        preview.select(scenario)
        showsSample = true
        showWindow()
    }

    private func openSampleReview() {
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

    private func scanNow() { Task { await reports.scanNow() } }

    private func reload() { Task { await reports.reload() } }

    private func quit() { NSApp.terminate(nil) }
}
