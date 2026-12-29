import Foundation

/// Run under the same exclusive lock as the command-line driver.
struct FixtureSettingsDriver {
    let store: FixtureStore
    let seal: Data
    let now: () -> Date

    func exchange(_ edit: ScheduleEdit?) throws -> ScheduleReading {
        try verify()
        if let edit {
            var adapter = store
            adapter.beforeLoad = { _ in try verify() }
            try adapter.updateSchedule(edit, now: now)
        }
        let (schedule, failed) = try store.observe()
        let current = now()
        let activation = schedule.enabled ? enabledAt(schedule.time, now: current) : nil
        return FixtureHistory(job: store.job).read(
            schedule: schedule, enabledAt: activation, failed: failed, now: current)
    }

    private func verify() throws {
        guard store.uid == getuid(), try FixtureSeal(job: store.job).encoded() == seal
        else { throw ScheduleError.unverifiedJob }
    }

    private func enabledAt(_ time: DailyScanTime, now: Date) -> Date? {
        let file = store.marker(for: time)
        var info = stat()
        guard lstat(file.path, &info) == 0, info.st_uid == getuid(), info.st_nlink == 1,
            info.st_mode & S_IFMT == S_IFREG, info.st_mode & 0o022 == 0, info.st_size == 20,
            let value = try? String(contentsOf: file, encoding: .utf8),
            let date = try? Date(value, strategy: .iso8601), date <= now
        else { return nil }
        return date
    }
}

extension FixtureStore {
    // Both the CLI and Settings must date every new activation, including re-enabling the same time.
    func updateSchedule(_ edit: ScheduleEdit, now: @escaping () -> Date) throws {
        var adapter = self
        adapter.beforeLoad = { time in
            try beforeLoad?(time)
            // A rollback reactivates the old calendar. Preserve its original deadline.
            if edit.previous.enabled && edit.previous.time == time { return }
            // An interrupted load must not revive a date from a prior activation.
            try Data().write(to: marker(for: time), options: .atomic)
        }
        adapter.afterLoad = { time in
            if edit.previous.enabled && edit.previous.time == time { return }
            let activation = Data(now().ISO8601Format().utf8)
            try activation.write(to: marker(for: time), options: .atomic)
        }
        _ = try ScheduleEditor(store: adapter).update(from: edit.previous, to: edit.requested)
    }

    fileprivate func marker(for time: DailyScanTime) -> URL {
        URL(filePath: job.root + "/enabled-\(time.hour)-\(time.minute)")
    }
}
