struct SampleSelection {
    let plan: SamplePlan
    let appliedRules: SampleRules
    let holds: [CleanupOutcome]
    let removed: Set<CleanupItem.ID>

    private var plannedItems: [CleanupItem] { plan.candidates.map(\.item) }

    var candidates: [CleanupItem] {
        let blocked = holds + ruleHolds
        let directHolds = Set(blocked.map(\.id))
        // An active checkout protects its caches. A policy that keeps a worktree can leave its caches eligible.
        let activeChildren = holds.reduce(into: Set<CleanupItem.ID>()) { $0.formUnion($1.item.includes) }
        let hidden = removed.union(directHolds).union(activeChildren)
        return
            plannedItems
            .filter { !hidden.contains($0.id) }
            .map { item in
                var adjusted = item
                if let estimate = item.gigabytes, !item.includes.isEmpty {
                    let previouslyRemoved = plannedItems.filter {
                        item.includes.contains($0.id) && removed.contains($0.id)
                    }
                    adjusted.gigabytes = max(0, estimate - previouslyRemoved.compactMap(\.gigabytes).reduce(0, +))
                }
                return adjusted
            }
    }

    var ruleHolds: [CleanupOutcome] {
        let direct: [CleanupOutcome] = plan.candidates.compactMap { target in
            let item = target.item
            guard !removed.contains(item.id), !holds.contains(where: { $0.id == item.id }) else { return nil }
            if item.kind == .worktree && appliedRules.keepsAtlasWorktrees {
                return CleanupOutcome(item: item, status: .held("Kept in Settings"))
            }
            guard let reason = appliedRules.hold(for: target, idleDays: target.idleDays) else { return nil }
            return CleanupOutcome(item: item, status: .held(reason))
        }
        let blocked = Set((direct + holds + plan.held).map(\.id))
        let covering = plannedItems.filter {
            !removed.contains($0.id) && !blocked.contains($0.id) && !$0.includes.isDisjoint(with: blocked)
        }
        return direct + covering.map { CleanupOutcome(item: $0, status: .held("Contains held caches")) }
    }
}
