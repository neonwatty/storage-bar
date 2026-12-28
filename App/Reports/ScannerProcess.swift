import Foundation

enum ScannerProcess {
    enum Failure: Error { case interrupted }

    static func run(
        _ executable: URL,
        arguments: [String],
        reportFolder: URL,
        runID: UUID = UUID(),
        diagnostics: @escaping @Sendable (ScanDiagnostic) -> Void = ScanDiagnostic.record
    ) throws -> Data {
        let process = Process()
        let output = Pipe()
        let errors = Pipe()
        process.executableURL = executable
        process.arguments = arguments
        process.standardOutput = output
        process.standardError = errors
        process.environment = [
            "HOME": FileManager.default.homeDirectoryForCurrentUser.path,
            "PATH": "/opt/homebrew/bin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin",
            "TZ": "America/Phoenix",
            "STORAGEBAR_SCAN_REPORT_DIRECTORY": reportFolder.path,
            "STORAGEBAR_SCAN_RUN_ID": runID.uuidString.lowercased()
        ]
        try process.run()

        let drained = DispatchGroup()
        let reader = errors.fileHandleForReading
        drained.enter()
        DispatchQueue.global(qos: .utility).async {
            defer { drained.leave() }
            ScanDiagnostic.drain(reader, receive: diagnostics)
        }
        let data = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        drained.wait()
        if process.terminationReason == .uncaughtSignal { throw Failure.interrupted }
        guard [0, 2].contains(process.terminationStatus) else {
            throw ReportReadError.unsupported
        }
        return data
    }
}
