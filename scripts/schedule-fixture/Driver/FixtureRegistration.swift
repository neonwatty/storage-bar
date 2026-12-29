import Foundation

/// A changed or ambiguous print format is unavailable, never equivalent to a disabled job.
struct FixtureRegistration {
    let status: Int32
    let output: String

    var failed: Bool {
        output.split(separator: "\n").contains { line in
            let field = line.trimmingCharacters(in: .whitespaces)
            if field.hasPrefix("last terminating signal = ") { return true }
            let prefix = "last exit code = "
            guard field.hasPrefix(prefix), let code = Int(field.dropFirst(prefix.count)) else { return false }
            return code != 0
        }
    }

    func isLoaded(_ job: FixtureJob, uid: uid_t, time: DailyScanTime) throws -> Bool {
        let lines = output.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }
        if status != 0 {
            let absent = "Could not find service \"\(job.label)\" in domain for user gui: \(uid)"
            guard lines.last == absent else { throw ScheduleError.unverifiedJob }
            return false
        }
        let clock = ["\"Hour\" => \(time.hour)", "\"Minute\" => \(time.minute)"]
        guard lines.first == "gui/\(uid)/\(job.label) = {",
            lines.filter({ $0.hasPrefix("properties = ") }) == ["properties = inferred program"],
            lines.contains("active count = 0"),
            lines.contains("path = " + job.plist),
            lines.contains("program = /usr/bin/env"),
            block("arguments", in: lines) == job.arguments,
            lines.filter({ $0.hasPrefix("stream = ") }) == ["stream = com.apple.launchd.calendarinterval"],
            block("descriptor", in: lines)?.sorted() == clock,
            !lines.contains(where: { $0.hasPrefix("run interval = ") })
        else { throw ScheduleError.unverifiedJob }
        return true
    }

    private func block(_ key: String, in lines: [String]) -> [String]? {
        let headers = lines.indices.filter { lines[$0] == key + " = {" }
        guard headers.count == 1, let start = headers.first,
            let end = lines[start...].firstIndex(of: "}")
        else { return nil }
        return Array(lines[(start + 1)..<end])
    }
}
