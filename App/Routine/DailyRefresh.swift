import Foundation

/// Coalesce new timestamps while the worker is busy. A batch's own rescan may already cover them.
struct DailyRefresh {
    private var newest = Date.distantPast
    private var pending = false
    private var cachesOnly = Set<CleanupItem.ID>()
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
    mutating func rememberSelection(
        in plan: SamplePlan?, including items: [CleanupItem], cachesOnly: Set<CleanupItem.ID>
    ) {
        let candidates = plan?.candidates ?? []
        guard !candidates.isEmpty || selected != nil else { return }
        self.cachesOnly = cachesOnly
        let included = Set(items.map(\.id))
        selected = candidates.reduce(into: [:]) { kept, candidate in
            if included.contains(candidate.item.id) { kept[candidate.item.id] = candidate.proof }
        }
    }

    mutating func restore(in plan: SamplePlan?, passive: Bool) -> (Set<CleanupItem.ID>, Set<CleanupItem.ID>) {
        if !passive {
            selected = nil
            cachesOnly = []
        }
        guard let selected, let plan else { return ([], []) }
        let skipped = Set(
            plan.candidates.compactMap { candidate in
                selected[candidate.item.id] == candidate.proof ? nil : candidate.item.id
            })
        // A new or previously skipped parent must never hide an unchanged selected child.
        let parents = plan.candidates.compactMap { candidate -> CleanupItem.ID? in
            let item = candidate.item
            guard !item.includes.isEmpty, skipped.contains(item.id) else { return nil }
            return cachesOnly.contains(item.id) || !item.includes.isSubset(of: skipped) ? item.id : nil
        }
        return (skipped, Set(parents))
    }
}
