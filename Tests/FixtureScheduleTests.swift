import Foundation
import Testing

private final class SyntheticRegistry {
    let job: FixtureJob
    var active: DailyScanTime?
    var exitCode = 0

    init(_ job: FixtureJob) { self.job = job }

    func invoke(_ command: [String]) throws -> FixtureRegistration {
        let domain = "gui/\(getuid())"
        let service = domain + "/" + job.label
        switch command {
        case ["print", service]:
            guard let active else {
                let absent = "Could not find service \"\(job.label)\" in domain for user gui: \(getuid())"
                return FixtureRegistration(status: 113, output: absent)
            }
            return FixtureRegistration(status: 0, output: description(for: active))
        case ["bootstrap", domain, job.plist]:
            try #require(active == nil)
            active = try job.savedTime(in: Data(contentsOf: URL(filePath: job.plist)), systemZone: DailySchedule.zone)
        case ["bootout", service]:
            try #require(active != nil)
            active = nil
        default:
            Issue.record("Unexpected scheduler command")
            throw ScheduleError.unverifiedJob
        }
        return FixtureRegistration(status: 0, output: "")
    }

    func description(for time: DailyScanTime) -> String {
        """
        gui/\(getuid())/\(job.label) = {
            active count = 0
            last exit code = \(exitCode)
            path = \(job.plist)
            program = /usr/bin/env
            arguments = {
                \(job.arguments.joined(separator: "\n"))
            }
            properties = inferred program
            stream = com.apple.launchd.calendarinterval
            descriptor = {
                "Minute" => \(time.minute)
                "Hour" => \(time.hour)
            }
        }
        """
    }
}

struct FixtureScheduleTests {
    private let job = FixtureJob(id: UUID(), sandboxed: true)
    private let files = FileManager.default

    @Test func readbackRejectsAnotherJobAnotherZoneAndExtraTriggers() throws {
        let time = try DailyScanTime(hour: 9, minute: 30)
        let original = try job.definition(time)
        #expect(try job.savedTime(in: original, systemZone: DailySchedule.zone) == time)
        #expect(throws: ScheduleError.unverifiedJob) { try job.savedTime(in: original, systemZone: "UTC") }
        #expect(throws: ScheduleError.unverifiedJob) {
            try FixtureJob(id: UUID(), sandboxed: true).savedTime(in: original, systemZone: DailySchedule.zone)
        }
        let other = try #require(String(data: original, encoding: .utf8)).replacingOccurrences(
            of: "<key>Label</key>", with: "<key>RunAtLoad</key><true/><key>Label</key>")
        #expect(throws: ScheduleError.unverifiedJob) {
            try job.savedTime(in: Data(other.utf8), systemZone: DailySchedule.zone)
        }
        let value = SyntheticRegistry(job).description(for: time)
        for invalid in [
            value.replacingOccurrences(of: "inferred program", with: "runatload | inferred program"),
            value.replacingOccurrences(of: "inferred program", with: "keepalive | inferred program"),
            value + "\nproperties = inferred program",
            value + "\nrun interval = 60 seconds",
            value + "\nstream = com.apple.launchd.calendarinterval",
            value.replacingOccurrences(of: "Hour\" => 9", with: "Hour\" => 8"),
            value.replacingOccurrences(of: job.root + "/reports", with: "/other"),
            value.replacingOccurrences(of: "active count = 0", with: "active count = 1")
        ] {
            #expect(throws: ScheduleError.unverifiedJob) {
                try FixtureRegistration(status: 0, output: invalid).isLoaded(job, uid: getuid(), time: time)
            }
        }
        #expect(throws: ScheduleError.unverifiedJob) {
            try FixtureRegistration(status: 1, output: "Unavailable").isLoaded(job, uid: getuid(), time: time)
        }
    }

    @Test func isolatedPlistSurvivesDisableEnableAndFailedReplacement() throws {
        let (registry, initial) = try prepare()
        defer { try? files.removeItem(atPath: job.root) }
        var store = FixtureStore(job: job, uid: getuid(), zone: { DailySchedule.zone }, run: registry.invoke)
        let off = DailySchedule(time: initial, enabled: false)
        let enabled = DailySchedule(time: initial, enabled: true)
        let editor = ScheduleEditor(store: store)
        #expect(try editor.update(from: off, to: enabled) == enabled)
        #expect(try editor.update(from: enabled, to: off) == off)
        #expect(try editor.update(from: off, to: enabled) == enabled)
        let new = try DailySchedule(time: DailyScanTime(hour: 11, minute: 45), enabled: true)
        let original = try Data(contentsOf: URL(filePath: job.plist))
        store.beforeLoad = { time in
            if time == new.time { throw ScheduleError.unverifiedJob }
        }
        #expect(throws: ScheduleError.updateFailedAndRestored) {
            try ScheduleEditor(store: store).update(from: enabled, to: new)
        }
        #expect(try store.read() == enabled)
        #expect(try Data(contentsOf: URL(filePath: job.plist)) == original)
        #expect(try editor.update(from: enabled, to: new) == new)
        #expect(try store.read() == new)
        try Data().write(to: URL(filePath: job.root + "/config.json"))
        #expect(throws: ScheduleError.unverifiedJob) { try store.read() }
    }

    private func prepare() throws -> (SyntheticRegistry, DailyScanTime) {
        try files.createDirectory(
            atPath: job.root, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        try files.createDirectory(atPath: job.root + "/Scanner/dist/maintenance", withIntermediateDirectories: true)
        let node = job.root + "/node"
        try #require(
            files.createFile(atPath: node, contents: Data("synthetic".utf8), attributes: [.posixPermissions: 0o700]))
        for file in FixtureStore.scannerFiles {
            try Data("synthetic".utf8).write(to: URL(filePath: job.root + "/" + file))
        }
        let registry = SyntheticRegistry(job)
        let store = FixtureStore(job: job, uid: getuid(), zone: { DailySchedule.zone }, run: registry.invoke)
        let initial = try DailyScanTime(hour: 9, minute: 30)
        try store.prepare(initial)
        return (registry, initial)
    }

    @Test func nonExecutableRuntimePreventsRegistration() throws {
        let (registry, initial) = try prepare()
        defer { try? files.removeItem(atPath: job.root) }
        let store = FixtureStore(job: job, uid: getuid(), zone: { DailySchedule.zone }, run: registry.invoke)
        let node = job.root + "/node"
        try files.moveItem(atPath: node, toPath: node + ".original")
        try Data("synthetic".utf8).write(to: URL(filePath: node), options: .withoutOverwriting)
        let off = DailySchedule(time: initial, enabled: false)
        let enabled = DailySchedule(time: initial, enabled: true)
        #expect(throws: ScheduleError.unverifiedJob) { try ScheduleEditor(store: store).update(from: off, to: enabled) }
        #expect(registry.active == nil)
    }

    @Test func runningInventoryPreventsRemovalAndEditHoldsLockUntilBootout() throws {
        let (registry, initial) = try prepare()
        defer { try? files.removeItem(atPath: job.root) }
        registry.active = initial
        let descriptor = open(job.root + "/locks/inventory.lock", O_CREAT | O_RDWR, 0o600)
        try #require(descriptor >= 0)
        defer { close(descriptor) }
        try #require(flock(descriptor, LOCK_EX | LOCK_NB) == 0)
        var removals = 0
        let store = FixtureStore(
            job: job, uid: getuid(), zone: { DailySchedule.zone },
            run: { command in
                if command.first == "bootout" {
                    removals += 1
                    let result = flock(descriptor, LOCK_EX | LOCK_NB)
                    let error = errno
                    #expect(result == -1 && error == EWOULDBLOCK)
                }
                return try registry.invoke(command)
            })
        let off = DailySchedule(time: initial, enabled: false)
        let enabled = DailySchedule(time: initial, enabled: true)
        #expect(throws: ScheduleError.self) { try store.step(from: enabled, to: off) }
        try #require(registry.active == initial && removals == 0)
        try #require(flock(descriptor, LOCK_UN) == 0)
        try store.step(from: enabled, to: off)
        #expect(registry.active == nil && removals == 1)
        #expect(flock(descriptor, LOCK_EX | LOCK_NB) == 0)
    }

    @Test func incompatibleLockDirectoryPreventsRegistration() throws {
        let (registry, initial) = try prepare()
        defer { try? files.removeItem(atPath: job.root) }
        let store = FixtureStore(job: job, uid: getuid(), zone: { DailySchedule.zone }, run: registry.invoke)
        let locks = job.root + "/locks"
        try files.moveItem(atPath: locks, toPath: locks + ".original")
        try files.createDirectory(
            atPath: locks, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o755])
        let off = DailySchedule(time: initial, enabled: false)
        let enabled = DailySchedule(time: initial, enabled: true)
        #expect(throws: ScheduleError.unverifiedJob) { try ScheduleEditor(store: store).update(from: off, to: enabled) }
        #expect(registry.active == nil)
    }

    @Test(arguments: ["daily.js", "node"])
    func incompletePayloadCannotBeEnabled(missing: String) throws {
        let (registry, initial) = try prepare()
        defer { try? files.removeItem(atPath: job.root) }
        let store = FixtureStore(job: job, uid: getuid(), zone: { DailySchedule.zone }, run: registry.invoke)
        if missing == "node" {
            let handle = try FileHandle(forWritingTo: URL(filePath: job.root + "/node"))
            try handle.truncate(atOffset: 0)
            try handle.close()
            try #require(access(job.root + "/node", X_OK) == 0)
        } else {
            try files.removeItem(atPath: job.root + "/Scanner/dist/maintenance/daily.js")
        }
        let off = DailySchedule(time: initial, enabled: false)
        let enabled = DailySchedule(time: initial, enabled: true)
        #expect(throws: ScheduleError.unverifiedJob) { try ScheduleEditor(store: store).update(from: off, to: enabled) }
        #expect(registry.active == nil)
    }

    @Test func settingsRelaunchAndMissedRunAreBasedOnTheVerifiedActivation() throws {
        let (registry, initial) = try prepare()
        defer { try? files.removeItem(atPath: job.root) }
        let store = FixtureStore(job: job, uid: getuid(), zone: { DailySchedule.zone }, run: registry.invoke)
        let start = try Date("2026-12-31T17:00:00Z", strategy: .iso8601)
        let seal = try FixtureSeal(job: job).encoded()
        let driver = FixtureSettingsDriver(store: store, seal: seal, now: { start })
        let off = DailySchedule(time: initial, enabled: false)
        let active = DailySchedule(time: initial, enabled: true)
        #expect(try driver.exchange(nil).schedule == off)
        let enabled = try driver.exchange(ScheduleEdit(previous: off, requested: active))
        #expect(enabled.outcome == .waiting)
        let due = try #require(enabled.next)
        let reopened = FixtureSettingsDriver(store: store, seal: seal, now: { due.addingTimeInterval(301) })
        let wake = try reopened.exchange(nil)
        #expect(wake.outcome == .missed)
        #expect(wake.next == due.addingTimeInterval(86_400))
        registry.exitCode = 2
        let failure = try reopened.exchange(nil)
        #expect(failure.lastExitFailed && failure.outcome == .missed)
        let disabled = try reopened.exchange(ScheduleEdit(previous: active, requested: off))
        #expect(disabled.outcome == .disabled)
        #expect(disabled.next == nil)
        #expect(registry.active == nil)
    }

    @Test func differentIdentityOrChangedPayloadRefusesEditsBeforeTouchingTheJob() throws {
        let (registry, initial) = try prepare()
        defer { try? files.removeItem(atPath: job.root) }
        let store = FixtureStore(job: job, uid: getuid(), zone: { DailySchedule.zone }, run: registry.invoke)
        let seal = try FixtureSeal(job: job).encoded()
        let original = try Data(contentsOf: URL(filePath: job.plist))
        let off = DailySchedule(time: initial, enabled: false)
        let other = try DailySchedule(time: DailyScanTime(hour: 8, minute: 45), enabled: true)
        let edit = ScheduleEdit(previous: off, requested: other)
        let unsealed = FixtureSettingsDriver(store: store, seal: Data(), now: { .now })
        #expect(throws: ScheduleError.unverifiedJob) { try unsealed.exchange(edit) }
        try Data("changed".utf8).write(to: URL(filePath: job.root + "/Scanner/daily.mjs"))
        let altered = FixtureSettingsDriver(store: store, seal: seal, now: { .now })
        #expect(throws: ScheduleError.unverifiedJob) { try altered.exchange(edit) }
        #expect(try Data(contentsOf: URL(filePath: job.plist)) == original)
        #expect(registry.active == nil)
    }

    @Test func reactivationFromTheDriverDoesNotReuseAnOlderDeadline() throws {
        let (registry, initial) = try prepare()
        defer { try? files.removeItem(atPath: job.root) }
        let store = FixtureStore(job: job, uid: getuid(), zone: { DailySchedule.zone }, run: registry.invoke)
        let seal = try FixtureSeal(job: job).encoded()
        let early = try Date("2026-12-31T16:00:00Z", strategy: .iso8601)
        let late = early.addingTimeInterval(3600)
        let app = FixtureSettingsDriver(store: store, seal: seal, now: { early })
        let off = DailySchedule(time: initial, enabled: false)
        let active = DailySchedule(time: initial, enabled: true)
        _ = try app.exchange(ScheduleEdit(previous: off, requested: active))
        _ = try app.exchange(ScheduleEdit(previous: active, requested: off))
        try store.updateSchedule(ScheduleEdit(previous: off, requested: active), now: { late })
        let reopened = FixtureSettingsDriver(store: store, seal: seal, now: { late })
        #expect(try reopened.exchange(nil).outcome == .waiting)
    }

    @Test func aDeadlineCrossedBeforeBootstrapIsNotAMissedScan() throws {
        let (registry, initial) = try prepare()
        defer { try? files.removeItem(atPath: job.root) }
        let due = try Date("2026-12-31T16:30:00Z", strategy: .iso8601)
        var clock = due.addingTimeInterval(-1)
        let store = FixtureStore(
            job: job, uid: getuid(), zone: { DailySchedule.zone },
            run: { command in
                if command.first == "bootstrap" { clock = due.addingTimeInterval(1) }
                return try registry.invoke(command)
            })
        let seal = try FixtureSeal(job: job).encoded()
        let driver = FixtureSettingsDriver(store: store, seal: seal, now: { clock })
        let off = DailySchedule(time: initial, enabled: false)
        let active = DailySchedule(time: initial, enabled: true)
        _ = try driver.exchange(ScheduleEdit(previous: off, requested: active))
        let reopened = FixtureSettingsDriver(store: store, seal: seal, now: { due.addingTimeInterval(301) })
        let reading = try reopened.exchange(nil)
        #expect(reading.outcome == .waiting)
        #expect(reading.next == due.addingTimeInterval(86_400))
    }
}
