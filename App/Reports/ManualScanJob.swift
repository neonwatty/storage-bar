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
        let lock = open(paths.lock.path, O_WRONLY | O_CREAT | O_NOFOLLOW | O_CLOEXEC, S_IRUSR | S_IWUSR)
        guard lock >= 0 else { throw posixFailure() }
        defer { _ = close(lock) }
        if flock(lock, LOCK_EX | LOCK_NB) != 0 {
            if errno == EWOULDBLOCK { return .joined }
            throw posixFailure()
        }

        let previous = try? ManualScanStatus.read(paths.status)
        let previousData = previous?.reportData
        let lastComplete = previous?.lastCompleteData
        try publish(
            ManualScanStatus(
                state: .scanning, startedAt: now, reportData: previousData, lastCompleteReportData: lastComplete
            ))
        let data: Data
        let report: DailyStorageReport
        do {
            if let planner {
                data = try planner(paths.planner, paths.arguments())
            } else {
                data = try ScannerProcess.run(paths.planner, arguments: paths.arguments(), reportFolder: paths.folder)
            }
            report = try DailyStorageReport.decode(data)
            guard report.observedAt >= now else { throw ReportReadError.unsupported }
        } catch {
            ScanDiagnostic.workerFailure(.inventoryUnavailable)
            try publish(
                ManualScanStatus(
                    state: .failed, startedAt: now, reportData: previousData, lastCompleteReportData: lastComplete
                ))
            return .failed
        }
        try publish(
            ManualScanStatus(
                state: .finished, startedAt: now, reportData: data,
                lastCompleteReportData: report.complete ? nil : lastComplete
            ))
        return .finished
    }

    private func publish(_ status: ManualScanStatus) throws {
        do {
            try status.save(paths.status)
        } catch {
            ScanDiagnostic.workerFailure(.publicationFailed)
            throw error
        }
    }

    private func posixFailure() -> NSError {
        let code = Int(errno)
        ScanDiagnostic.workerFailure(.lockUnavailable)
        return NSError(domain: NSPOSIXErrorDomain, code: code)
    }
}
