import Foundation

/// Coalesce new timestamps while the worker is busy. A batch's own rescan may already cover them.
struct DailyRefresh {
    private var newest = Date.distantPast
    private var pending = false
    private var selected: [CleanupItem.ID: [String: String]]?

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

    // Carry only selection intent between observations. Matching the worker's evidence also
    // prevents a replacement at the same path from silently inheriting a selection.
    mutating func rememberSelection(in plan: SamplePlan?, skipping skipped: Set<CleanupItem.ID>) {
        let candidates = plan?.candidates ?? []
        guard !candidates.isEmpty || selected != nil else { return }
        selected = candidates.reduce(into: [:]) { kept, candidate in
            if !skipped.contains(candidate.item.id) { kept[candidate.item.id] = candidate.proof }
        }
    }

    mutating func exclusions(in plan: SamplePlan?, passive: Bool) -> Set<CleanupItem.ID> {
        if !passive { selected = nil }
        guard let selected, let plan else { return [] }
        return Set(
            plan.candidates.compactMap { candidate in
                selected[candidate.item.id] == candidate.proof ? nil : candidate.item.id
            })
    }
}
