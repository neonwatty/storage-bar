import AppKit
import SwiftUI

struct StorageMenu: View {
    @Environment(\.openWindow) private var openWindow
    let workspace: ReviewWorkspace
    let reports: LiveStorageReports

    var body: some View {
        if let preview = workspace.active {
            reviewActions(preview)
        } else {
            reportActions
        }
        if workspace.routine != nil, workspace.source != .routine {
            Button("Back to Cleanup", action: returnToCleanup)
                .disabled(workspace.active?.isBusy == true || reports.isScanning)
        }
        Divider()
        if workspace.sample.runner == nil {
            Menu("Sample Data") {
                ForEach(PreviewScenario.allCases) { scenario in
                    Button(scenario.rawValue) { openSample(scenario) }
                }
            }
            .disabled(workspace.active?.isBusy == true || workspace.active?.policy?.changed == true)
        }
        Button("Quit StorageBar", action: quit)
            .keyboardShortcut("q")
    }

    private func reviewActions(_ preview: CleanupPreview) -> some View {
        Group {
            if let available = preview.available {
                Text("\(preview.title) · \(available) available")
            } else {
                Text(preview.title)
            }
            if let activity = preview.activity {
                Text(activity.label)
            } else if preview.sampleUnavailable {
                Text("Scan unavailable")
            } else if preview.plan == nil {
                Text("Scan needed")
            } else if preview.rulesChanged {
                Text("Rules changed")
            } else if !preview.scenario.canReview {
                Text(preview.scenario.rawValue)
            } else {
                Text("Scanned \(preview.scannedAt.formatted(date: .omitted, time: .shortened))")
            }
            Divider()
            Button("Review Cleanup…") { showReviewPage(.review) }
                .disabled(preview.policy?.changed == true)
            Button("Scan Now") {
                showReviewPage(.review)
                Task { await preview.scan() }
            }
            .disabled(preview.isBusy || preview.policy?.changed == true)
            Button("History…") { showReviewPage(.history) }
                .disabled(preview.policy?.changed == true)
            if preview.hasSettings {
                Button("Settings…") { showReviewPage(.settings) }
                    .keyboardShortcut(",")
            }
            if workspace.allowsDailyReports {
                Divider()
                Button("Show Daily Report") {
                    workspace.show(.reports)
                    showWindow()
                }
                .disabled(preview.isBusy)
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
            Button(reportActionTitle, action: showWindow)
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

    private var reportActionTitle: String {
        guard reports.hasFolder else { return "Connect Daily Reports…" }
        return workspace.routine == nil ? "Review Cleanup…" : "Show Daily Report"
    }

    private func openSample(_ scenario: PreviewScenario) {
        workspace.showSample(scenario)
        showWindow()
    }

    private func showReviewPage(_ page: CleanupPreview.Page) {
        workspace.active?.show(page)
        showWindow()
    }

    private func returnToCleanup() {
        workspace.show(.routine)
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
