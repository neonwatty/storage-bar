import Foundation
import Observation

@MainActor @Observable
final class ScheduleSettingsModel {
    typealias Exchange = @Sendable (ScheduleEdit?) async throws -> ScheduleReading

    private let exchange: Exchange
    private(set) var reading: ScheduleReading?
    private(set) var busy = false
    private(set) var issue: ScheduleError?
    var daily = false
    var time = Date.now

    init(exchange: @escaping Exchange) {
        self.exchange = exchange
    }

    var pending: ScheduleEdit? {
        let clock = DailySchedule.calendar.dateComponents([.hour, .minute], from: time)
        guard let previous = reading?.schedule, let hour = clock.hour, let minute = clock.minute,
            let selected = try? DailyScanTime(hour: hour, minute: minute)
        else { return nil }
        let requested = DailySchedule(time: selected, enabled: daily)
        return previous == requested ? nil : ScheduleEdit(previous: previous, requested: requested)
    }

    func monitor() async {
        while !Task.isCancelled {
            await refresh()
            do {
                try await Task.sleep(for: .seconds(30))
            } catch { return }
        }
    }

    func refresh() async {
        // launchd may be busy when the Mac wakes. Retry reads without repeating any write.
        guard !busy, issue == nil || issue == .unverifiedJob else { return }
        await perform(nil)
    }

    func reload() async {
        guard !busy else { return }
        issue = nil
        reading = nil
        await perform(nil)
    }

    func save() async {
        guard !busy, let pending else { return }
        await perform(pending)
    }

    private func perform(_ edit: ScheduleEdit?) async {
        busy = true
        defer { busy = false }
        do {
            let current = try await exchange(edit)
            if let edit, current.schedule != edit.requested { throw ScheduleError.recoveryUnverified }
            if edit == nil, let pending {
                guard pending.previous == current.schedule else { throw ScheduleError.stale }
            } else {
                let clock = current.schedule.time
                guard
                    let date = DailySchedule.calendar.date(
                        bySettingHour: clock.hour, minute: clock.minute, second: 0, of: current.observedAt)
                else { throw ScheduleError.invalidTime }
                time = date
                daily = current.schedule.enabled
            }
            issue = nil
            reading = current
        } catch {
            reading = nil
            issue = (error as? ScheduleError) ?? .unverifiedJob
        }
    }
}
