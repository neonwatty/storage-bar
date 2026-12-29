import Foundation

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
    case ("seal", 1):
        _ = try store.read()
        let bytes = try FixtureSeal(job: store.job).encoded()
        FileHandle.standardOutput.write(bytes)
        return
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
            try adapter.updateSchedule(ScheduleEdit(previous: previous, requested: next), now: { .now })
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
    try FixtureSession.withStore(for: job) { store in
        try execute(Array(arguments.dropFirst()), store: store)
    }
}

do {
    try runFixture()
} catch {
    print("Failed", (error as? ScheduleError) ?? .unverifiedJob)
    exit(1)
}
