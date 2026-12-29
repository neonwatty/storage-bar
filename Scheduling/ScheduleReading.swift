import Foundation

struct ScheduleEdit: Sendable {
    let previous: DailySchedule
    let requested: DailySchedule
}

struct ScheduleReading: Equatable, Sendable {
    enum Outcome: Equatable, Sendable {
        case disabled, waiting, pending, missed, late, alreadyPublished, complete, incomplete, unavailable
        case earlierScan(late: Bool)
    }

    let schedule: DailySchedule
    let observedAt: Date
    let lastSuccess: Date?
    let outcome: Outcome
    var lastExitFailed = false

    var next: Date? { schedule.nextScan(after: observedAt) }
}
