import Foundation
import Testing

private final class SyntheticRegistry {
    let job: FixtureJob
    var active: DailyScanTime?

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
            path = \(job.plist)
            program = /usr/bin/env
            arguments = {
                \(job.arguments.joined(separator: "\n"))
            }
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
        try files.createDirectory(
            atPath: job.root, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        defer { try? files.removeItem(atPath: job.root) }
        try files.createDirectory(atPath: job.root + "/Scanner/dist/maintenance", withIntermediateDirectories: true)
        for file in ["node", "Scanner/daily.mjs", "Scanner/dist/maintenance/scan-lock.node"] {
            try Data().write(to: URL(filePath: job.root + "/" + file))
        }
        let registry = SyntheticRegistry(job)
        var store = FixtureStore(job: job, uid: getuid(), zone: { DailySchedule.zone }, run: registry.invoke)
        let initial = try DailyScanTime(hour: 9, minute: 30)
        try store.prepare(initial)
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
}
