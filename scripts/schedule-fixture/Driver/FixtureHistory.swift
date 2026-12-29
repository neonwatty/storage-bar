import Foundation

/// Only the isolated daily publisher writes this directory. No manual report counts as a scheduled run.
struct FixtureHistory {
    private struct Monitoring: Decodable {
        let day: String
        let timezone: String
    }
    private struct Activity: Decodable { let available: Bool }
    private struct Disk: Decodable { let freeBytes: Int64 }
    private struct Archive: Decodable {
        let mode: String
        let schemaVersion: Int
        let observedAt: String
        let monitoring: Monitoring
        let activity: Activity
        let disk: Disk
        let issues: [String]
        let entries: [String]

        func success(day: String, at now: Date) throws -> Date {
            let date = try Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(observedAt)
            guard mode == "plan", schemaVersion == 2, day == monitoring.day, monitoring.timezone == DailySchedule.zone,
                activity.available, disk.freeBytes >= 0, issues.isEmpty, entries.isEmpty, date <= now,
                day == FixtureHistory.day(date) || day == FixtureHistory.day(date.addingTimeInterval(-86_400))
            else { throw ScheduleError.unverifiedJob }
            return date
        }
    }

    private struct Publication {
        let observed: Date
        let finished: Date
    }

    let job: FixtureJob
    var completion: (Date, Date) -> Date = { _, finished in finished }

    func read(schedule: DailySchedule, enabledAt: Date?, failed: Bool, now: Date) -> ScheduleReading {
        let due = enabledAt.flatMap { schedule.latestDue(since: $0, at: now) }
        let target = due.map(Self.day)
        let evidence = evidence(target: target, now: now)
        let outcome: ScheduleReading.Outcome
        if !schedule.enabled {
            outcome = .disabled
        } else if evidence.invalid {
            outcome = .incomplete
        } else if enabledAt == nil || !evidence.available {
            outcome = .unavailable
        } else if let due {
            outcome = Self.result(due: due, published: evidence.scheduled, now: now)
        } else {
            outcome = .waiting
        }
        // The last process exit has no date. Keep it separate from the evidence for this deadline.
        return ScheduleReading(
            schedule: schedule, observedAt: now, lastSuccess: evidence.lastSuccess, outcome: outcome,
            lastExitFailed: failed)
    }

    private struct Evidence {
        var available = true
        var lastSuccess: Date?
        var scheduled: Publication?
        var invalid = false
    }

    private func evidence(target: String?, now: Date) -> Evidence {
        var result = Evidence()
        let folder = job.root + "/reports"
        guard let files = try? FileManager.default.contentsOfDirectory(atPath: folder) else {
            return Evidence(available: false)
        }
        let dated = files.filter { $0.wholeMatch(of: /[0-9]{4}-[0-9]{2}-[0-9]{2}\.json/) != nil }
        for name in dated.sorted(by: >) {
            let day = String(name.dropLast(5))
            let success = try? archive(at: folder + "/" + name, day: day, now: now)
            // A job delayed until wake names the archive for its actual start day.
            // Only the scheduled publisher writes here. Older damage cannot mask a new deadline.
            if result.lastSuccess == nil, day >= (target ?? day) {
                result.scheduled = success
                if success == nil { result.invalid = true }
            }
            result.lastSuccess = result.lastSuccess ?? success?.observed
            if result.lastSuccess != nil && day <= (target ?? day) { break }
        }
        return result
    }

    private static func result(due: Date, published: Publication?, now: Date) -> ScheduleReading.Outcome {
        let grace: TimeInterval = 300
        if let published {
            // The publisher keeps one archive per day, even if the trigger moves later.
            if published.finished < due { return .alreadyPublished }
            let late = published.finished.timeIntervalSince(due) > grace
            if published.observed < due { return .earlierScan(late: late) }
            return late ? .late : .complete
        }
        return now.timeIntervalSince(due) > grace ? .missed : .pending
    }

    private static func day(_ date: Date) -> String {
        let format = Date.ISO8601FormatStyle(timeZone: DailySchedule.calendar.timeZone).year().month().day()
        return date.formatted(format)
    }

    private func archive(at path: String, day: String, now: Date) throws -> Publication {
        let descriptor = open(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC)
        guard descriptor >= 0 else { throw ScheduleError.unverifiedJob }
        defer { close(descriptor) }
        var info = stat()
        let limit = 1_048_576
        guard fstat(descriptor, &info) == 0, info.st_uid == getuid(), info.st_mode & S_IFMT == S_IFREG,
            info.st_nlink == 1, info.st_mode & 0o022 == 0, info.st_size <= limit,
            let bytes = try FileHandle(fileDescriptor: descriptor, closeOnDealloc: false).read(upToCount: limit + 1),
            bytes.count == info.st_size
        else { throw ScheduleError.unverifiedJob }
        let archive = try JSONDecoder().decode(Archive.self, from: bytes)
        let observed = try archive.success(day: day, at: now)
        // The private publisher links the dated name and unlinks its temporary name.
        // With a single link remaining, inode change time includes both publication steps.
        let stamp = info.st_ctimespec
        let changed = Date(timeIntervalSince1970: Double(stamp.tv_sec) + Double(stamp.tv_nsec) / 1e9)
        let finished = completion(observed, changed)
        guard finished <= now else { throw ScheduleError.unverifiedJob }
        return Publication(observed: observed, finished: max(observed, finished))
    }
}
