import Foundation

/// This is an isolated development job. It accepts no source paths, labels or executable overrides.
struct FixtureJob {
    let id: UUID
    let sandboxed: Bool

    var label: String { "com.storagebar.fixture." + id.uuidString.lowercased() }
    var root: String {
        let name = "StorageBarSchedule-" + id.uuidString.lowercased()
        if sandboxed { return FileManager.default.temporaryDirectory.appending(component: name).path }
        return "/private/tmp/" + name
    }
    var plist: String { root + "/" + label + ".plist" }

    var arguments: [String] {
        let settings = environment.map { "\($0.key)=\($0.value)" }.sorted()
        return ["/usr/bin/env", "-i"] + settings + [
            root + "/node", root + "/Scanner/daily.mjs",
            "--config", root + "/config.json",
            "--report-dir", root + "/reports"
        ]
    }

    var environment: [String: String] {
        [
            "HOME": root + "/home",
            "PATH": "/usr/bin:/bin",
            "STORAGEBAR_SCAN_LOCK_DIRECTORY": root + "/locks",
            "STORAGEBAR_SCAN_REPORT_DIRECTORY": root + "/reports"
        ]
    }

    var config: Data {
        Data(#"{"repositories":[],"diskPath":"\#(root)","orbStack":false,"worktreeDays":7}"#.utf8)
    }

    func definition(_ time: DailyScanTime) throws -> Data {
        let job: [String: Any] = [
            "Label": label,
            "ProgramArguments": arguments,
            "StartCalendarInterval": ["Hour": time.hour, "Minute": time.minute]
        ]
        return try PropertyListSerialization.data(fromPropertyList: job, format: .xml, options: 0)
    }

    func savedTime(in data: Data, systemZone: String) throws -> DailyScanTime {
        guard systemZone == DailySchedule.zone,
            let job = try PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any],
            let calendar = job["StartCalendarInterval"] as? [String: Int],
            let hour = calendar["Hour"], let minute = calendar["Minute"]
        else { throw ScheduleError.unverifiedJob }
        let time = try DailyScanTime(hour: hour, minute: minute)
        // Only accept our exact canonical file. This excludes additional triggers, options and arguments.
        guard try definition(time) == data else { throw ScheduleError.unverifiedJob }
        return time
    }
}
