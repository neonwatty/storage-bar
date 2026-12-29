import Foundation

enum FixtureSession {
    static func withStore<T>(for job: FixtureJob, perform: (FixtureStore) throws -> T) throws -> T {
        let directory = open(job.root, O_DIRECTORY | O_RDONLY | O_NOFOLLOW | O_CLOEXEC)
        guard directory >= 0 else { throw ScheduleError.unverifiedJob }
        defer { close(directory) }
        var info = stat()
        guard fstat(directory, &info) == 0, info.st_uid == getuid(), info.st_mode & 0o777 == 0o700,
            flock(directory, LOCK_EX | LOCK_NB) == 0
        else { throw ScheduleError.unverifiedJob }
        let store = FixtureStore(
            job: job, uid: getuid(), zone: { TimeZone.autoupdatingCurrent.identifier }, run: invoke)
        return try perform(store)
    }

    private static func invoke(_ arguments: [String]) throws -> FixtureRegistration {
        let process = Process()
        process.executableURL = URL(filePath: "/bin/launchctl")
        process.arguments = arguments
        process.environment = ["PATH": "/usr/bin:/bin", "LC_ALL": "C"]
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = pipe
        try process.run()
        let data = try pipe.fileHandleForReading.readToEnd() ?? Data()
        process.waitUntilExit()
        guard process.terminationReason == .exit, let output = String(data: data, encoding: .utf8) else {
            throw ScheduleError.unverifiedJob
        }
        return FixtureRegistration(status: process.terminationStatus, output: output)
    }
}
