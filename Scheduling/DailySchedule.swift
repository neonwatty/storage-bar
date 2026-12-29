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

    func nextScan(after date: Date) -> Date? {
        guard enabled, let zone = TimeZone(identifier: Self.zone) else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let clock = DateComponents(hour: time.hour, minute: time.minute, second: 0)
        return calendar.nextDate(after: date, matching: clock, matchingPolicy: .strict)
    }
}

enum ScheduleError: Error {
    case invalidTime
    case unverifiedJob
    case stale
    case updateFailedAndRestored
    case recoveryUnverified
}
