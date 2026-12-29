import Foundation
import Testing

private final class SyntheticSchedule: ScheduleStore {
    var state: DailySchedule
    var writes: [DailySchedule] = []
    var failures: Set<Int> = []
    var lostResponse: Int?
    var externalChange: DailySchedule?

    init(_ state: DailySchedule) {
        self.state = state
    }

    func read() -> DailySchedule { state }

    func step(from previous: DailySchedule, to next: DailySchedule) throws {
        #expect(previous == state)
        writes.append(next)
        if failures.contains(writes.count) { throw ScheduleError.unverifiedJob }
        state = externalChange ?? next
        if lostResponse == writes.count { throw ScheduleError.unverifiedJob }
    }
}

struct ScheduleEditorTests {
    private func schedule(_ hour: Int, enabled: Bool = true) throws -> DailySchedule {
        try DailySchedule(time: DailyScanTime(hour: hour, minute: 30), enabled: enabled)
    }

    @Test func phoenixTriggerIsStrictlyAfterTheRequest() throws {
        let morning = try schedule(9)
        let date = try Date("2026-12-31T16:30:00Z", strategy: .iso8601)
        #expect(morning.nextScan(after: date.addingTimeInterval(-1)) == date)
        #expect(morning.nextScan(after: date) == date.addingTimeInterval(86_400))
        #expect(try schedule(9, enabled: false).nextScan(after: date) == nil)
        #expect(throws: ScheduleError.invalidTime) { try self.schedule(24) }
        #expect(throws: ScheduleError.invalidTime) { try DailyScanTime(hour: 23, minute: 60) }
    }

    @Test func onlyOneTriggerIsActiveAndStaleEditsCannotWrite() throws {
        let original = try schedule(9)
        let requested = try schedule(10)
        let store = SyntheticSchedule(original)
        let editor = ScheduleEditor(store: store)
        #expect(try editor.update(from: original, to: requested) == requested)
        #expect(try editor.update(from: requested, to: requested) == requested)
        #expect(throws: ScheduleError.stale) { try editor.update(from: original, to: original) }
        #expect(try store.writes == [schedule(9, enabled: false), schedule(10, enabled: false), requested])
    }

    @Test(arguments: [1, 2, 3])
    func recoversWhetherOrNotTheFailedStepTookEffect(step: Int) throws {
        for applied in [true, false] {
            let original = try schedule(9)
            let store = SyntheticSchedule(original)
            if applied { store.lostResponse = step } else { store.failures = [step] }
            let editor = ScheduleEditor(store: store)
            #expect(throws: ScheduleError.updateFailedAndRestored) {
                try editor.update(from: original, to: self.schedule(10))
            }
            #expect(store.state == original)
        }
    }

    @Test func unverifiedRecoveryIsExplicitAndAThirdStateIsNeverOverwritten() throws {
        let original = try schedule(9)
        let store = SyntheticSchedule(original)
        store.failures = [3, 4]
        let editor = ScheduleEditor(store: store)
        #expect(throws: ScheduleError.recoveryUnverified) {
            try editor.update(from: original, to: self.schedule(10))
        }
        #expect(try store.state == schedule(10, enabled: false))
        store.state = original
        store.externalChange = try schedule(11)
        #expect(throws: ScheduleError.recoveryUnverified) {
            try editor.update(from: original, to: self.schedule(10))
        }
        #expect(store.writes.count == 5)
        #expect(try store.state == schedule(11))
    }
}
