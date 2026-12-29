import Foundation

struct DailyScanTime: Equatable, Sendable {
    let hour: Int
    let minute: Int

    init(hour: Int, minute: Int) throws {
        guard (0...23).contains(hour), (0...59).contains(minute) else {
            throw ScheduleError.invalidTime
        }
        self.hour = hour
        self.minute = minute
    }
}

struct DailySchedule: Equatable, Sendable {
    // Both the dated report and its history use the Phoenix calendar.
    static let zone = "America/Phoenix"

    let time: DailyScanTime
    let enabled: Bool

    static var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        // Verified schedules always use Phoenix. Never substitute the viewer's time zone.
        if let phoenix = TimeZone(identifier: zone) { calendar.timeZone = phoenix }
        return calendar
    }

    func latestDue(since activation: Date, at now: Date) -> Date? {
        guard enabled else { return nil }
        let clock = DateComponents(hour: time.hour, minute: time.minute, second: 0)
        guard
            let due = Self.calendar.nextDate(
                after: Date(timeIntervalSince1970: now.timeIntervalSince1970.rounded(.down) + 1),
                matching: clock, matchingPolicy: .strict, direction: .backward),
            due > activation
        else { return nil }
        return due
    }

    func nextScan(after date: Date) -> Date? {
        guard enabled, TimeZone(identifier: Self.zone) != nil else { return nil }
        let clock = DateComponents(hour: time.hour, minute: time.minute, second: 0)
        return Self.calendar.nextDate(after: date, matching: clock, matchingPolicy: .strict)
    }
}

enum ScheduleError: Error, Equatable {
    case invalidTime
    case unverifiedJob
    case stale
    case updateFailedAndRestored
    case recoveryUnverified
}
