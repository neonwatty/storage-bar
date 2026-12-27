import Foundation
import Observation

@MainActor
@Observable
final class LiveStorageReports {
    private static let bookmarkKey = "dailyReportFolder"
    private var bookmark = UserDefaults.standard.data(forKey: bookmarkKey)
    private var monitor: Task<Void, Never>?
    private var request = UUID()

    private(set) var report: DailyStorageReport?
    private(set) var manualStatus: ManualScanStatus?
    private(set) var supportsManualScan = false
    private(set) var isReading = false
    private(set) var failure: String?

    var hasFolder: Bool { bookmark != nil }

    var manualScanMessage: String? {
        guard supportsManualScan, let status = manualStatus else { return nil }
        let age = Date.now.timeIntervalSince(status.startedAt)
        if status.state == .scanning && (0...180).contains(age) { return "Scanning…" }
        if status.state == .failed { return "Manual scan failed. The previous report is still available." }
        return nil
    }

    var canShowOpportunity: Bool { warning == nil && report?.ready.isEmpty == false }

    var warning: String? {
        if let failure { return failure }
        guard let report else { return nil }
        if !report.complete { return "Scan incomplete" }
        if !report.isFresh(at: .now) { return "Report out of date" }
        return nil
    }

    func startMonitoring() {
        guard monitor == nil else { return }
        monitor = Task { [weak self] in
            while self != nil && !Task.isCancelled {
                await self?.reload()
                try? await Task.sleep(for: .seconds(300))
            }
        }
    }

    func connect(_ folder: URL) async {
        let token = UUID()
        request = token
        isReading = true
        failure = nil
        do {
            let newBookmark = try await ReportFolder.bookmark(for: folder)
            guard request == token else { return }
            bookmark = newBookmark
            UserDefaults.standard.set(newBookmark, forKey: Self.bookmarkKey)
            report = nil
            manualStatus = nil
            supportsManualScan = false
            isReading = false
            await reload()
        } catch {
            guard request == token else { return }
            isReading = false
            failure = "Could not open this folder. Choose the daily report folder again."
        }
    }

    func reload() async {
        guard let bookmark, !isReading else { return }
        let token = UUID()
        request = token
        isReading = true
        defer { if request == token { isReading = false } }
        do {
            let result = try await ReportFolder.read(bookmark)
            guard request == token else { return }
            if let renewed = result.renewedBookmark {
                self.bookmark = renewed
                UserDefaults.standard.set(renewed, forKey: Self.bookmarkKey)
            }
            report = result.snapshot.report
            manualStatus = result.snapshot.manual
            supportsManualScan = result.snapshot.supportsManualScan
            failure = result.snapshot.failure
        } catch {
            guard request == token else { return }
            failure = (error as? ReportReadError)?.message ?? "Could not read the latest report."
        }
    }
}
