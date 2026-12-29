import Foundation
import Observation

@MainActor
@Observable
final class LiveStorageReports: ReportPresentation {
    private static let bookmarkKey = "dailyReportFolder"
    private var bookmark = UserDefaults.standard.data(forKey: bookmarkKey)
    private var monitor: Task<Void, Never>?
    @ObservationIgnored private var onFreshReport: ((Date) -> Void)?
    private var request = UUID()
    private var requestedScan = false
    private var scanFailure: String?
    private var latestObservation: DailyStorageReport?

    private(set) var report: DailyStorageReport?
    private(set) var manualStatus: ManualScanStatus?
    private(set) var supportsManualScan = false
    private(set) var isReading = false
    private(set) var failure: String?

    var hasFolder: Bool { bookmark != nil }

    var scanIssues: [String] { latestObservation?.issues ?? [] }

    var showingPreviousReport: Bool { report?.complete == true && latestObservation?.complete == false }

    var isScanning: Bool {
        if requestedScan { return true }
        guard supportsManualScan, let status = manualStatus, status.state == .scanning else { return false }
        return ScanWorkerLauncher.isRunning
    }

    var manualScanMessage: String? {
        if isScanning { return "Scanning…" }
        if let scanFailure { return scanFailure }
        guard supportsManualScan, let status = manualStatus, status.state != .finished,
            status.startedAt > (report?.observedAt ?? .distantPast)
        else { return nil }
        return report == nil ? "Manual scan failed." : "Manual scan failed. Showing the previous report."
    }

    var canShowOpportunity: Bool { warning == nil && report?.ready.isEmpty == false }

    var warning: String? {
        if let failure { return failure }
        guard let report else { return nil }
        if latestObservation?.complete == false { return "Scan incomplete" }
        if !report.isFresh(at: .now) { return "Report out of date" }
        return nil
    }

    func startMonitoring(onFreshReport: @escaping (Date) -> Void) {
        guard monitor == nil else { return }
        self.onFreshReport = onFreshReport
        // The menu bar continues to observe new reports after the review window closes.
        monitor = Task { [weak self] in
            while self != nil && !Task.isCancelled {
                await self?.reload()
                try? await Task.sleep(for: .seconds(self?.isScanning == true ? 1 : 300))
            }
        }
    }

    func connect(_ folder: URL) async {
        guard !isScanning else { return }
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
            latestObservation = nil
            manualStatus = nil
            scanFailure = nil
            supportsManualScan = false
            isReading = false
            await reload()
        } catch {
            guard request == token else { return }
            isReading = false
            failure = "Could not open this folder. Choose the daily report folder again."
        }
    }

    func scanNow() async {
        guard supportsManualScan, !isScanning else { return }
        let previousStart = manualStatus?.startedAt
        requestedScan = true
        scanFailure = nil
        defer { requestedScan = false }
        do {
            let worker = try await ScanWorkerLauncher.start()
            try await watchScan(after: previousStart, workerExited: { worker.isTerminated })
        } catch is CancellationError {
            return
        } catch {
            scanFailure = "Could not start the storage scanner."
        }
    }

    private func watchScan(after previousStart: Date?, workerExited: () -> Bool) async throws {
        var exitedWithoutStatus = false
        while !Task.isCancelled {
            await reload()
            if let status = manualStatus, status.startedAt != previousStart, status.state != .scanning { return }
            if !isReading && workerExited() && !ScanWorkerLauncher.isRunning {
                if exitedWithoutStatus {
                    scanFailure = "The scanner exited without publishing a result."
                    return
                }
                exitedWithoutStatus = true
            } else {
                exitedWithoutStatus = false
            }
            try await Task.sleep(for: .seconds(1))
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
            latestObservation = result.snapshot.latest
            manualStatus = result.snapshot.manual
            supportsManualScan = result.snapshot.supportsManualScan
            failure = result.snapshot.failure
            if let date = result.snapshot.refreshDate { onFreshReport?(date) }
        } catch {
            guard request == token else { return }
            failure = (error as? ReportReadError)?.message ?? "Could not read the latest report."
        }
    }
}
