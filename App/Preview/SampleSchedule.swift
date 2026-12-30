import Foundation

struct SampleSchedule: Codable, Equatable {
    var daily = true
    var time = Calendar.current.date(bySettingHour: 8, minute: 0, second: 0, of: .now) ?? .now

    func next(after date: Date) -> Date? {
        guard daily else { return nil }
        let calendar = Calendar.current
        let clock = calendar.dateComponents([.hour, .minute], from: time)
        return calendar.nextDate(after: date, matching: clock, matchingPolicy: .nextTime)
    }
}
