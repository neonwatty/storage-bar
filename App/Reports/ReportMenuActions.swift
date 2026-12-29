import SwiftUI

@MainActor
protocol ReportPresentation {
    var report: DailyStorageReport? { get }
    var manualScanMessage: String? { get }
    var warning: String? { get }
    var showingPreviousReport: Bool { get }
    var scanIssues: [String] { get }
    var supportsManualScan: Bool { get }
    var isScanning: Bool { get }
    var isReading: Bool { get }
}

struct ReportMenuActions: View {
    let reports: any ReportPresentation
    let title: String
    let showWindow: () -> Void
    let scanNow: () -> Void
    let reload: (() -> Void)?

    var body: some View {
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
            Button(title, action: showWindow)
            if reports.supportsManualScan {
                Button("Scan Now", action: scanNow)
                    .disabled(reports.isScanning)
            }
            if let reload {
                Button("Reload Report", action: reload)
                    .disabled(reports.isReading)
            }
        }
    }
}
