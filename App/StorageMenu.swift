import AppKit
import SwiftUI

struct StorageMenu: View {
    @Environment(\.openWindow) private var openWindow
    @Binding var showsSample: Bool

    let fixtureOnly: Bool
    let reports: LiveStorageReports
    let preview: CleanupPreview

    var body: some View {
        if showsSample {
            sampleActions
        } else {
            reportActions
        }
        Divider()
        if preview.fixtures == nil {
            Menu("Sample Data") {
                ForEach(PreviewScenario.allCases) { scenario in
                    Button(scenario.rawValue) { openSample(scenario) }
                }
            }
            .disabled(preview.isBusy)
        }
        Button("Quit StorageBar", action: quit)
            .keyboardShortcut("q")
    }

    private var sampleActions: some View {
        Group {
            let source =
                preview.usesProjects ? "Test Projects" : preview.fixtures == nil ? "Sample Data" : "Test Caches"
            Text("\(source) · \(preview.available) available")
            if let activity = preview.activity {
                Text(activity.label)
            } else if preview.sampleUnavailable {
                Text("Scan unavailable")
            } else if preview.rulesChanged {
                Text("Rules changed")
            } else if !preview.scenario.canReview {
                Text(preview.scenario.rawValue)
            } else {
                Text("Scanned \(preview.scannedAt.formatted(date: .omitted, time: .shortened))")
            }
            Divider()
            Button("Review Cleanup…") { showSamplePage(.review) }
            Button("Scan Now") {
                showSamplePage(.review)
                Task { await preview.scan() }
            }
            .disabled(preview.isBusy)
            Button("History…") { showSamplePage(.history) }
            if !preview.usesProjects {
                Button("Settings…") { showSamplePage(.settings) }
                    .keyboardShortcut(",")
            }
            if !fixtureOnly {
                Divider()
                Button("Show Daily Report") {
                    preview.leaveSample()
                    showsSample = false
                    showWindow()
                }
            }
        }
    }

    private var reportActions: some View {
        Group {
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
    }

    private func openSample(_ scenario: PreviewScenario) {
        preview.select(scenario)
        showsSample = true
        showWindow()
    }

    private func showSamplePage(_ page: CleanupPreview.Page) {
        preview.show(page)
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
