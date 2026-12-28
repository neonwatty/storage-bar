import Darwin
import Foundation

struct ManualScanJob {
    enum Completion: Equatable {
        case finished
        case failed
        case joined
    }

    let paths: ScanPaths

    func run(
        now: Date = .now,
        planner: ((URL, [String]) throws -> Data)? = nil
    ) throws -> Completion {
        let runID = UUID()
        let lock = open(paths.lock.path, O_WRONLY | O_CREAT | O_NOFOLLOW | O_CLOEXEC, S_IRUSR | S_IWUSR)
        guard lock >= 0 else { throw posixFailure(runID) }
        defer { _ = close(lock) }
        if flock(lock, LOCK_EX | LOCK_NB) != 0 {
            if errno == EWOULDBLOCK { return .joined }
            throw posixFailure(runID)
        }

        let previous = try? ManualScanStatus.read(paths.status)
        let previousData = previous?.reportData
        let lastComplete = previous?.lastCompleteData
        try publish(
            runID,
            ManualScanStatus(
                state: .scanning, startedAt: now, reportData: previousData, lastCompleteReportData: lastComplete
            ))
        let data: Data
        let report: DailyStorageReport
        do {
            if let planner {
                data = try planner(paths.planner, paths.arguments())
            } else {
                data = try ScannerProcess.run(
                    paths.planner, arguments: paths.arguments(), reportFolder: paths.folder, runID: runID)
            }
            report = try DailyStorageReport.decode(data)
            guard report.observedAt >= now else { throw ReportReadError.unsupported }
        } catch {
            ScanDiagnostic.manual(
                runID, event: .failed,
                outcome: error is ScannerProcess.Failure ? .interrupted : .inventoryUnavailable)
            try publish(
                runID,
                ManualScanStatus(
                    state: .failed, startedAt: now, reportData: previousData, lastCompleteReportData: lastComplete
                ))
            return .failed
        }
        try publish(
            runID,
            ManualScanStatus(
                state: .finished, startedAt: now, reportData: data,
                lastCompleteReportData: report.complete ? nil : lastComplete
            ))
        ScanDiagnostic.manual(runID, event: .published, outcome: report.complete ? .complete : .incomplete)
        return .finished
    }

    private func publish(_ runID: UUID, _ status: ManualScanStatus) throws {
        do {
            try status.save(paths.status)
        } catch {
            ScanDiagnostic.manual(runID, event: .failed, outcome: .publicationFailed)
            throw error
        }
    }

    private func posixFailure(_ runID: UUID) -> NSError {
        let code = Int(errno)
        ScanDiagnostic.manual(runID, event: .failed, outcome: .lockUnavailable)
        return NSError(domain: NSPOSIXErrorDomain, code: code)
    }
}
