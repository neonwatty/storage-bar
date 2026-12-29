/// Only the sample walkthrough simulates local state or changes to available space.
struct CleanupSimulation {
    private(set) var availableGB = 42.6
    private(set) var holds: [CleanupOutcome] = []
    private(set) var removed: Set<CleanupItem.ID> = []

    mutating func receipt(for approval: SampleApproval, scenario: PreviewScenario) -> SampleReceiptRecord {
        let batch = approval.items
        let before = availableGB
        let changed = batch.first { $0.kind == .worktree }?.id ?? batch.first?.id
        let results = batch.enumerated().map { index, item in
            let status = outcome(for: item, scenario: scenario, index: index, changed: item.id == changed)
            return CleanupOutcome(item: item, status: status)
        }
        return SampleReceiptRecord(
            id: approval.id, date: .now, results: results,
            space: .simulated(before: before, after: availableGB))
    }

    private mutating func outcome(
        for item: CleanupItem, scenario: PreviewScenario, index: Int, changed: Bool
    ) -> CleanupOutcome.Status {
        if scenario == .changed && changed {
            let status = CleanupOutcome.Status.held("Item now in use")
            holds.append(CleanupOutcome(item: item, status: status))
            return status
        }
        if index > 0 && scenario == .interrupted { return .notRun("Interrupted") }
        if index == 0 {
            switch scenario {
            case .failed:
                return .failed("Permission denied")
            case .alreadyRemoved:
                removed.insert(item.id)
                removed.formUnion(item.includes)
                return .alreadyRemoved
            default:
                break
            }
        }
        let covered = item.includes.intersection(removed)
        let previouslyFreed = covered.compactMap { CleanupFixtures.measuredGB[$0] }.reduce(0, +)
        availableGB += max(0, (CleanupFixtures.measuredGB[item.id] ?? 0) - previouslyFreed)
        removed.insert(item.id)
        removed.formUnion(item.includes)
        return .removed
    }
}
