import Foundation
import Observation

@MainActor
@Observable
final class CleanupPreview {
    private(set) var scenario = PreviewScenario.ready
    private(set) var receipt: [CleanupOutcome] = []
    private(set) var holds: [CleanupOutcome] = []
    private(set) var showsReceipt = false
    private(set) var scanDate: Date?

    private var removed: Set<CleanupItem.ID> = []
    private var skipped: Set<CleanupItem.ID> = []
    private var cachesOnly: Set<CleanupItem.ID> = []

    private var candidates: [CleanupItem] {
        guard scenario.canReview, scenario != .empty else { return [] }
        let heldIDs = Set(holds.map(\.id))
        let heldChildren = holds.reduce(into: Set<CleanupItem.ID>()) { $0.formUnion($1.item.includes) }
        let hidden = removed.union(heldIDs).union(heldChildren)
        return CleanupFixtures.ready.filter { !hidden.contains($0.id) && $0.includes.isDisjoint(with: heldIDs) }
    }

    var ready: [CleanupItem] {
        let parents = candidates.filter { !cachesOnly.contains($0.id) }
        let covered = parents.reduce(into: Set<CleanupItem.ID>()) { $0.formUnion($1.includes) }
        return parents.filter { !covered.contains($0.id) }
    }

    var included: [CleanupItem] { ready.filter { !skipped.contains($0.id) } }

    var rows: [CleanupItem] {
        let visible = Set(ready.map(\.id)).union(cachesOnly)
        return candidates.filter { visible.contains($0.id) }
    }

    var held: [CleanupOutcome] { CleanupFixtures.held + holds }

    func select(_ scenario: PreviewScenario) {
        self.scenario = scenario
        receipt = []
        holds = []
        showsReceipt = false
        scanDate = nil
        removed = []
        skipped = []
        cachesOnly = []
    }

    func scan() {
        if scenario == .stale { scenario = .ready }
        if scenario.canReview { scanDate = .now }
    }

    func showReview() { showsReceipt = false }

    func showReceipt() { showsReceipt = true }

    func toggle(_ item: CleanupItem) {
        guard ready.contains(item) else { return }
        if skipped.remove(item.id) == nil { skipped.insert(item.id) }
    }

    func includeAll() { skipped.removeAll() }

    func usesCaches(for item: CleanupItem) -> Bool { cachesOnly.contains(item.id) }

    func useCaches(for item: CleanupItem) {
        guard ready.contains(item), candidates.contains(where: { item.includes.contains($0.id) }) else { return }
        cachesOnly.insert(item.id)
        skipped.subtract(item.includes)
    }

    func useWorktree(_ item: CleanupItem) {
        guard cachesOnly.remove(item.id) != nil else { return }
        skipped.remove(item.id)
    }

    func clean() {
        let batch = included
        guard !batch.isEmpty else { return }
        let scenario = self.scenario
        receipt = batch.enumerated().map { index, item in
            let status = outcome(for: item, scenario: scenario, isFirst: index == 0)
            return CleanupOutcome(item: item, status: status)
        }
        self.scenario = .ready
        skipped.removeAll()
        cachesOnly.removeAll()
        showsReceipt = true
    }

    private func outcome(for item: CleanupItem, scenario: PreviewScenario, isFirst: Bool) -> CleanupOutcome.Status {
        if isFirst && scenario == .changed {
            let status = CleanupOutcome.Status.held("Checkout in use")
            holds.append(CleanupOutcome(item: item, status: status))
            return status
        }
        removed.insert(item.id)
        removed.formUnion(item.includes)
        return isFirst && scenario == .alreadyRemoved ? .alreadyRemoved : .removed
    }
}
