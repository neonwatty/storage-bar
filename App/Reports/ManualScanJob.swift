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
        planner: (URL, [String]) throws -> Data = runPlanner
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
        try ManualScanStatus(
            state: .scanning, startedAt: now, reportData: previousData, lastCompleteReportData: lastComplete
        ).save(paths.status)
        let data: Data
        let report: DailyStorageReport
        do {
            data = try planner(paths.planner, paths.arguments())
            report = try DailyStorageReport.decode(data)
            guard report.observedAt >= now else { throw ReportReadError.unsupported }
        } catch {
            try ManualScanStatus(
                state: .failed, startedAt: now, reportData: previousData, lastCompleteReportData: lastComplete
            ).save(paths.status)
            return .failed
        }
        try ManualScanStatus(
            state: .finished, startedAt: now, reportData: data,
            lastCompleteReportData: report.complete ? nil : lastComplete
        ).save(paths.status)
        return .finished
    }

    private static func runPlanner(_ executable: URL, _ arguments: [String]) throws -> Data {
        let process = Process()
        let output = Pipe()
        process.executableURL = executable
        process.arguments = arguments
        process.standardOutput = output
        process.standardError = FileHandle.nullDevice
        process.environment = [
            "HOME": FileManager.default.homeDirectoryForCurrentUser.path,
            "PATH": "/opt/homebrew/bin:/usr/local/bin:/usr/sbin:/usr/bin:/bin:/sbin",
            "TZ": "America/Phoenix"
        ]
        try process.run()
        let data = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        guard process.terminationReason == .exit, [0, 2].contains(process.terminationStatus) else {
            throw ReportReadError.unsupported
        }
        return data
    }

    private func posixFailure() -> NSError {
        NSError(domain: NSPOSIXErrorDomain, code: Int(errno))
    }
}
