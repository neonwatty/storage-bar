import Foundation
import Testing

struct ScheduleHistoryTests {
    let job = FixtureJob(id: UUID(), sandboxed: true)
    let files = FileManager.default

    // The fixed calendar examples simulate immediate publication at the observation time.
    private var simulatedHistory: FixtureHistory {
        FixtureHistory(job: job, completion: { observed, _ in observed })
    }

    private func publish(day: String, observed: String, issues: String = "[]") throws {
        let report = """
            {"mode":"plan","schemaVersion":2,"observedAt":"\(observed)","activity":{"available":true},
             "disk":{"freeBytes":100},"issues":\(issues),"entries":[],
             "monitoring":{"day":"\(day)","timezone":"America/Phoenix"}}
            """
        try Data(report.utf8).write(to: URL(filePath: job.root + "/reports/\(day).json"))
    }

    @Test func wakeDistinguishesPendingMissedLateAndFailedWithoutLosingTheLastSuccess() throws {
        try files.createDirectory(atPath: job.root + "/reports", withIntermediateDirectories: true)
        defer { try? files.removeItem(atPath: job.root) }
        let due = try Date("2026-12-31T16:30:00Z", strategy: .iso8601)
        let schedule = try DailySchedule(time: DailyScanTime(hour: 9, minute: 30), enabled: true)
        let history = simulatedHistory
        func read(_ seconds: TimeInterval) -> ScheduleReading {
            history.read(
                schedule: schedule, enabledAt: due.addingTimeInterval(-100), failed: false,
                now: due.addingTimeInterval(seconds))
        }
        try publish(day: "2026-12-30", observed: "2026-12-30T16:30:00.000Z")
        #expect(read(-0.01).outcome == .waiting)
        #expect(read(0).outcome == .pending)
        #expect(read(300).outcome == .pending)
        #expect(read(301).outcome == .missed)
        #expect(read(301).lastSuccess == due.addingTimeInterval(-86_400))
        try publish(day: "2026-12-31", observed: "2026-12-31T16:40:00.000Z")
        #expect(read(601).lastSuccess == due.addingTimeInterval(600))
        #expect(read(601).outcome == .late)
        try publish(day: "2026-12-31", observed: "2026-12-31T16:30:04.000Z")
        #expect(read(601).outcome == .complete)
        try publish(day: "2026-12-31", observed: "2026-12-31T16:30:04.000Z", issues: #"["failed"]"#)
        #expect(read(601).outcome == .incomplete)
        #expect(read(601).lastSuccess == due.addingTimeInterval(-86_400))
        try Data().write(to: URL(filePath: job.root + "/reports/2026-12-31.json"))
        #expect(read(601).outcome == .incomplete)
        #expect(read(601).lastSuccess == due.addingTimeInterval(-86_400))
    }

    @Test func laterTriggerDoesNotClaimAnEarlierDailyReportAsItsOwn() throws {
        try files.createDirectory(atPath: job.root + "/reports", withIntermediateDirectories: true)
        defer { try? files.removeItem(atPath: job.root) }
        let earlier = try Date("2026-12-31T16:30:00Z", strategy: .iso8601)
        try publish(day: "2026-12-31", observed: "2026-12-31T16:30:00.000Z")
        let schedule = try DailySchedule(time: DailyScanTime(hour: 10, minute: 30), enabled: true)
        let reading = simulatedHistory.read(
            schedule: schedule, enabledAt: earlier.addingTimeInterval(60), failed: false,
            now: earlier.addingTimeInterval(4000))
        #expect(reading.lastSuccess == earlier)
        #expect(reading.outcome == .alreadyPublished)
    }

    @Test func phoenixMidnightAcceptsAQueuedPublicationButRejectsFutureAndLinkedFiles() throws {
        try files.createDirectory(atPath: job.root + "/reports", withIntermediateDirectories: true)
        defer { try? files.removeItem(atPath: job.root) }
        let due = try Date("2027-01-01T06:59:00Z", strategy: .iso8601)
        let schedule = try DailySchedule(time: DailyScanTime(hour: 23, minute: 59), enabled: true)
        let history = simulatedHistory
        func read(_ seconds: TimeInterval) -> ScheduleReading {
            history.read(
                schedule: schedule, enabledAt: due.addingTimeInterval(-10), failed: false,
                now: due.addingTimeInterval(seconds))
        }
        try publish(day: "2026-12-31", observed: "2027-01-01T07:00:02.000Z")
        #expect(read(60).outcome == .incomplete)
        #expect(read(63).outcome == .complete)
        #expect(read(63).next == due.addingTimeInterval(86_400))
        let path = job.root + "/reports/2026-12-31.json"
        try files.moveItem(atPath: path, toPath: path + ".original")
        try files.createSymbolicLink(atPath: path, withDestinationPath: path + ".original")
        #expect(read(63).outcome == .incomplete)
        #expect(read(63).lastSuccess == nil)
    }

    @Test func olderDamageCannotHideAMissedDeadlineOrDisabledSchedule() throws {
        try files.createDirectory(atPath: job.root + "/reports", withIntermediateDirectories: true)
        defer { try? files.removeItem(atPath: job.root) }
        let due = try Date("2026-12-31T16:30:00Z", strategy: .iso8601)
        let clock = try DailyScanTime(hour: 9, minute: 30)
        try publish(day: "2026-12-29", observed: "2026-12-29T16:30:00.000Z")
        try Data().write(to: URL(filePath: job.root + "/reports/2026-12-30.json"))
        func read(_ enabled: Bool) -> ScheduleReading {
            simulatedHistory.read(
                schedule: DailySchedule(time: clock, enabled: enabled), enabledAt: due.addingTimeInterval(-60),
                failed: false, now: due.addingTimeInterval(301))
        }
        #expect(read(true).outcome == .missed)
        #expect(read(true).lastSuccess == due.addingTimeInterval(-172_800))
        #expect(read(false).outcome == .disabled)
    }

    @Test func publisherStartingAfterMidnightCanSatisfyThePreviousTrigger() throws {
        try files.createDirectory(atPath: job.root + "/reports", withIntermediateDirectories: true)
        defer { try? files.removeItem(atPath: job.root) }
        let due = try Date("2027-01-01T06:59:00Z", strategy: .iso8601)
        let schedule = try DailySchedule(time: DailyScanTime(hour: 23, minute: 59), enabled: true)
        let history = simulatedHistory
        func read(_ seconds: TimeInterval) -> ScheduleReading {
            history.read(
                schedule: schedule, enabledAt: due.addingTimeInterval(-60), failed: false,
                now: due.addingTimeInterval(seconds))
        }
        try publish(day: "2027-01-01", observed: "2027-01-01T07:10:00.000Z")
        #expect(read(720).outcome == .late)
        #expect(read(720).lastSuccess == due.addingTimeInterval(660))
        #expect(read(86_701).outcome == .alreadyPublished)
        try publish(day: "2027-01-01", observed: "2027-01-01T07:10:00.000Z", issues: #"["unavailable"]"#)
        #expect(read(720).outcome == .incomplete)
    }

    @Test func lastProcessFailureDoesNotReplaceEvidenceForTheCurrentDeadline() throws {
        try files.createDirectory(atPath: job.root + "/reports", withIntermediateDirectories: true)
        defer { try? files.removeItem(atPath: job.root) }
        let due = try Date("2026-12-31T16:30:00Z", strategy: .iso8601)
        let schedule = try DailySchedule(time: DailyScanTime(hour: 9, minute: 30), enabled: true)
        let history = simulatedHistory
        func read() -> ScheduleReading {
            history.read(
                schedule: schedule, enabledAt: due.addingTimeInterval(-100_000), failed: true,
                now: due.addingTimeInterval(301))
        }
        try publish(day: "2026-12-30", observed: "2026-12-30T16:31:00.000Z", issues: #"["partial"]"#)
        #expect(read().lastExitFailed && read().outcome == .missed)
        try publish(day: "2026-12-31", observed: "2026-12-31T16:31:00.000Z", issues: #"["partial"]"#)
        #expect(read().lastExitFailed && read().outcome == .incomplete)
    }

    @Test func publicationAfterGraceIsLateEvenWhenInventoryBeganOnTime() throws {
        try files.createDirectory(atPath: job.root + "/reports", withIntermediateDirectories: true)
        defer { try? files.removeItem(atPath: job.root) }
        let calendar = DailySchedule.calendar
        let due = try #require(calendar.dateInterval(of: .minute, for: .now.addingTimeInterval(-600))?.start)
        let time = try DailyScanTime(
            hour: calendar.component(.hour, from: due), minute: calendar.component(.minute, from: due))
        let schedule = DailySchedule(time: time, enabled: true)
        let format = Date.ISO8601FormatStyle(timeZone: calendar.timeZone).year().month().day()
        let observed = due.addingTimeInterval(4).formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true))
        try publish(day: due.formatted(format), observed: observed)
        let reading = FixtureHistory(job: job).read(
            schedule: schedule, enabledAt: due.addingTimeInterval(-60), failed: false, now: .now)
        #expect(reading.lastSuccess == due.addingTimeInterval(4))
        #expect(reading.outcome == .late)
    }

    @Test func anEarlierObservationIsNotAnEarlierPublication() throws {
        try files.createDirectory(atPath: job.root + "/reports", withIntermediateDirectories: true)
        defer { try? files.removeItem(atPath: job.root) }
        let due = try Date("2026-12-31T16:30:00Z", strategy: .iso8601)
        let schedule = try DailySchedule(time: DailyScanTime(hour: 9, minute: 30), enabled: true)
        try publish(day: "2026-12-31", observed: "2026-12-31T16:29:00.000Z")
        func result(_ seconds: TimeInterval) -> ScheduleReading.Outcome {
            let history = FixtureHistory(job: job, completion: { _, _ in due.addingTimeInterval(seconds) })
            return history.read(
                schedule: schedule, enabledAt: due.addingTimeInterval(-100_000), failed: false,
                now: due.addingTimeInterval(600)
            ).outcome
        }
        #expect(result(-1) == .alreadyPublished)
        #expect(result(0) == .earlierScan(late: false))
        #expect(result(300) == .earlierScan(late: false))
        #expect(result(301) == .earlierScan(late: true))
    }
}
