/// The caller holds exclusive access to one job throughout the transaction.
/// Read both saved and registered state. Refuse an unfamiliar job or time zone.
/// Each step must recheck its precondition before making a single change.
protocol ScheduleStore {
    func read() throws -> DailySchedule
    func step(from previous: DailySchedule, to next: DailySchedule) throws
}

struct ScheduleEditor {
    let store: any ScheduleStore

    func update(from previous: DailySchedule, to requested: DailySchedule) throws -> DailySchedule {
        guard try store.read() == previous else { throw ScheduleError.stale }
        var current = previous
        for next in steps(from: previous, to: requested) {
            do {
                try move(from: current, to: next)
                current = next
            } catch ScheduleError.stale {
                throw current == previous ? ScheduleError.stale : ScheduleError.recoveryUnverified
            } catch {
                // A failed command may already have taken effect. Never overwrite a third state.
                guard let observed = try? store.read(), observed == current || observed == next else {
                    throw ScheduleError.recoveryUnverified
                }
                try restore(from: observed, to: previous)
                throw ScheduleError.updateFailedAndRestored
            }
        }
        return current
    }

    private func move(from current: DailySchedule, to next: DailySchedule) throws {
        try store.step(from: current, to: next)
        guard try store.read() == next else { throw ScheduleError.unverifiedJob }
    }

    private func restore(from observed: DailySchedule, to original: DailySchedule) throws {
        var current = observed
        for next in steps(from: observed, to: original) {
            do {
                try move(from: current, to: next)
            } catch {
                guard (try? store.read()) == next else { throw ScheduleError.recoveryUnverified }
            }
            current = next
        }
    }

    private func steps(from current: DailySchedule, to requested: DailySchedule) -> [DailySchedule] {
        guard current != requested else { return [] }
        guard current.time != requested.time else { return [requested] }
        var path: [DailySchedule] = []
        if current.enabled { path.append(DailySchedule(time: current.time, enabled: false)) }
        path.append(DailySchedule(time: requested.time, enabled: false))
        if requested.enabled { path.append(requested) }
        return path
    }
}
