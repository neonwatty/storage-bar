import Foundation
import Observation

@MainActor
@Observable
final class RoutineReports: ReportPresentation {
    private(set) var report: DailyStorageReport?
    private(set) var isScanning = false
    private(set) var warning: String?
    let showingPreviousReport = false
    let supportsManualScan = true
    let isReading = false
    let scanIssues: [String] = []
    var manualScanMessage: String? { isScanning ? "Scanning…" : nil }

    func scan() async {
        guard !isScanning else { return }
        isScanning = true
        defer { isScanning = false }
        report = nil
        warning = nil
        do {
            report = try await RoutineScan.read()
        } catch {
            warning = "Scan unavailable. Check the app, worker and private registration."
        }
    }

    func scanNow() {
        Task { await scan() }
    }
}
