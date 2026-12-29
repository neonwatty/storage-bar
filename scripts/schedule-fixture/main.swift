import Foundation

private func invoke(_ arguments: [String]) throws -> FixtureRegistration {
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

private func token(_ schedule: DailySchedule) -> String {
    let clock = String(format: "%02d:%02d", schedule.time.hour, schedule.time.minute)
    return clock + (schedule.enabled ? "-on" : "-off")
}

private func parse(_ value: String) throws -> DailySchedule {
    guard let hour = Int(value.prefix(2)), let minute = Int(value.dropFirst(3).prefix(2)) else {
        throw ScheduleError.invalidTime
    }
    let time = try DailyScanTime(hour: hour, minute: minute)
    let state = DailySchedule(time: time, enabled: value.hasSuffix("-on"))
    guard token(state) == value else { throw ScheduleError.invalidTime }
    return state
}

private func execute(_ arguments: [String], store: FixtureStore) throws {
    switch (arguments.first, arguments.count) {
    case ("prepare", 1):
        try store.prepare(DailyScanTime(hour: 9, minute: 30))
    case ("read", 1):
        break
    case ("set", 3), ("fail-load", 3):
        let previous = try parse(arguments[1])
        let next = try parse(arguments[2])
        var adapter = store
        var injected = false
        if arguments[0] == "fail-load" {
            guard next.enabled, previous.enabled, next.time != previous.time else { throw ScheduleError.invalidTime }
            adapter.beforeLoad = { time in
                guard time == next.time else { return }
                injected = true
                throw ScheduleError.unverifiedJob
            }
        }
        do {
            _ = try ScheduleEditor(store: adapter).update(from: previous, to: next)
        } catch ScheduleError.updateFailedAndRestored where injected {
            guard try store.read() == previous else { throw ScheduleError.recoveryUnverified }
            print("restored")
        }
    default:
        throw ScheduleError.unverifiedJob
    }
    let schedule = try store.read()
    let next = schedule.nextScan(after: .now)?.ISO8601Format() ?? "none"
    print(token(schedule), DailySchedule.zone, "next", next)
}

private func runFixture() throws {
    let arguments = Array(CommandLine.arguments.dropFirst())
    guard let value = arguments.first, let id = UUID(uuidString: value) else { throw ScheduleError.unverifiedJob }
    let job = FixtureJob(id: id, sandboxed: false)
    let directory = open(job.root, O_DIRECTORY | O_RDONLY | O_NOFOLLOW | O_CLOEXEC)
    guard directory >= 0 else { throw ScheduleError.unverifiedJob }
    defer { close(directory) }
    var info = stat()
    guard fstat(directory, &info) == 0, info.st_uid == getuid(), info.st_mode & 0o777 == 0o700,
        flock(directory, LOCK_EX | LOCK_NB) == 0
    else { throw ScheduleError.unverifiedJob }
    let store = FixtureStore(job: job, uid: getuid(), zone: { TimeZone.current.identifier }, run: invoke)
    try execute(Array(arguments.dropFirst()), store: store)
}

do {
    try runFixture()
} catch {
    print("Failed", (error as? ScheduleError) ?? .unverifiedJob)
    exit(1)
}
