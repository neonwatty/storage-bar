import Foundation

/// Coalesce new timestamps while the worker is busy. A batch's own rescan may already cover them.
struct DailyRefresh {
    private var newest = Date.distantPast
    private var pending = false

    mutating func needsScan(report: Date?, worker: Date?, busy: Bool) -> Bool {
        if let report, report > newest {
            newest = report
            pending = true
        }
        guard pending, !busy else { return false }
        // Consume the notification before starting work, even when the worker later fails.
        pending = false
        return newest > (worker ?? .distantPast)
    }
}
