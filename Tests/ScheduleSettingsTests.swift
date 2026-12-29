import Foundation
import Testing

private actor ScheduleSource {
    let now: Date
    var state: DailySchedule
    var writes = 0
    var failure: ScheduleError?

    init() throws {
        now = try Date("2026-12-31T14:00:00Z", strategy: .iso8601)
        state = try DailySchedule(time: DailyScanTime(hour: 9, minute: 30), enabled: false)
    }

    func change() { state = DailySchedule(time: state.time, enabled: !state.enabled) }

    func refuse(_ error: ScheduleError?) { failure = error }

    func exchange(_ edit: ScheduleEdit?) throws -> ScheduleReading {
        if let failure { throw failure }
        if let edit {
            guard edit.previous == state else { throw ScheduleError.stale }
            state = edit.requested
            writes += 1
        }
        return ScheduleReading(schedule: state, observedAt: now, lastSuccess: nil, outcome: .waiting)
    }
}

@MainActor
struct ScheduleSettingsTests {
    @Test func changesStayInTheDraftUntilSavedAndRelaunchReadsTheActualJob() async throws {
        let source = try ScheduleSource()
        let model = ScheduleSettingsModel { try await source.exchange($0) }
        await model.refresh()
        #expect(!model.daily)
        #expect(DailySchedule.calendar.component(.hour, from: model.time) == 9)
        #expect(DailySchedule.calendar.component(.minute, from: model.time) == 30)
        model.daily = true
        let expected = try Date("2026-12-31T17:15:00Z", strategy: .iso8601)
        model.time = expected
        await model.refresh()
        #expect(model.pending?.requested.time.hour == 10)
        #expect(model.pending?.requested.time.minute == 15)
        #expect(model.reading?.next == nil)
        #expect(await source.writes == 0)
        await model.save()
        await model.save()
        #expect(await source.writes == 1)
        #expect(model.pending == nil)
        #expect(model.reading?.next == expected)
        let reopened = ScheduleSettingsModel { try await source.exchange($0) }
        await reopened.refresh()
        #expect(reopened.daily)
        #expect(reopened.reading == model.reading)
        #expect(reopened.time == expected)
    }

    @Test func changedRegistrationOnWakeCannotOverwriteTheNewState() async throws {
        let source = try ScheduleSource()
        let model = ScheduleSettingsModel { try await source.exchange($0) }
        await model.refresh()
        model.time = model.time.addingTimeInterval(60)
        await source.change()
        await model.refresh()
        #expect(model.issue == .stale)
        #expect(model.reading == nil)
        await model.save()
        #expect(await source.writes == 0)
        await model.reload()
        #expect(model.daily)
        #expect(model.issue == nil)
        #expect(model.pending == nil)
    }

    @Test func busySchedulerOnWakeRecoversByReadingWithoutAnEdit() async throws {
        let source = try ScheduleSource()
        let model = ScheduleSettingsModel { try await source.exchange($0) }
        await source.refuse(.unverifiedJob)
        await model.refresh()
        #expect(model.issue == .unverifiedJob)
        #expect(model.reading == nil)
        await source.refuse(nil)
        await model.refresh()
        #expect(model.reading != nil)
        #expect(model.issue == nil)
        #expect(await source.writes == 0)
    }

    @Test(arguments: [ScheduleError.unverifiedJob, .updateFailedAndRestored, .recoveryUnverified])
    func unavailableOrUnconfirmedSaveClearsTheTriggerUntilFreshReadback(_ failure: ScheduleError) async throws {
        let source = try ScheduleSource()
        let model = ScheduleSettingsModel { try await source.exchange($0) }
        await model.refresh()
        model.daily = true
        await source.refuse(failure)
        await model.save()
        #expect(model.issue == failure)
        #expect(model.reading == nil)
        #expect(model.pending == nil)
        await source.refuse(nil)
        await model.save()
        #expect(await source.writes == 0)
        await model.reload()
        #expect(!model.daily)
        #expect(model.issue == nil)
    }

    @Test func draftSurvivesTransientFailureButCannotOverwriteAnotherSchedule() async throws {
        let source = try ScheduleSource()
        let model = ScheduleSettingsModel { try await source.exchange($0) }
        await model.refresh()
        let edited = model.time.addingTimeInterval(60)
        model.time = edited
        await source.refuse(.unverifiedJob)
        await model.refresh()
        #expect(model.reading == nil && model.pending == nil)
        await model.save()
        await source.refuse(nil)
        await model.refresh()
        #expect(model.time == edited && model.pending?.requested.time.minute == 31)
        await source.refuse(.unverifiedJob)
        await model.refresh()
        await source.change()
        await source.refuse(nil)
        await model.refresh()
        #expect(model.issue == .stale)
        await model.save()
        #expect(await source.writes == 0)
        await model.reload()
        #expect(model.daily && model.pending == nil)
    }
}
