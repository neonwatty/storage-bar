import Foundation
import Observation

@MainActor
@Observable
final class CleanupPreview {
    enum Page: String, CaseIterable, Identifiable {
        case review = "Review"
        case history = "History"
        case settings = "Settings"

        var id: Self { self }
    }

    enum Activity {
        case scanning
        case cleaning

        var label: String { self == .scanning ? "Scanning…" : "Cleaning…" }
    }

    var rules = SampleRules()
    var schedule = SampleSchedule()
    private(set) var page = Page.review
    private(set) var activity: Activity?
    private(set) var scenario = PreviewScenario.ready
    private(set) var selectedReceipt: SampleReceiptRecord?
    private(set) var history = [CleanupFixtures.yesterday()]
    private(set) var availableGB = 42.6
    private(set) var scannedAt = Date.now

    private var appliedRules = SampleRules()
    private var holds: [CleanupOutcome] = []
    private var removed: Set<CleanupItem.ID> = []
    private var skipped: Set<CleanupItem.ID> = []
    private var cachesOnly: Set<CleanupItem.ID> = []

    var isBusy: Bool { activity != nil }
    var canReview: Bool { scenario.canReview && !rulesChanged }
    var rulesChanged: Bool { rules != appliedRules }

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

    var held: [CleanupOutcome] {
        guard scenario != .empty else { return [] }
        return CleanupFixtures.held + holds + ruleHolds
    }

    private var candidates: [CleanupItem] {
        guard canReview, scenario != .empty else { return [] }
        let blocked = holds + ruleHolds
        let directHolds = Set(blocked.map(\.id))
        // An active checkout protects its caches. A policy that keeps a worktree can leave its caches eligible.
        let activeChildren = holds.reduce(into: Set<CleanupItem.ID>()) { $0.formUnion($1.item.includes) }
        let hidden = removed.union(directHolds).union(activeChildren)
        return CleanupFixtures.ready
            .filter { !hidden.contains($0.id) }
            .map { item in
                var adjusted = item
                if let estimate = item.gigabytes, !item.includes.isEmpty {
                    let previouslyRemoved = CleanupFixtures.ready.filter {
                        item.includes.contains($0.id) && removed.contains($0.id)
                    }
                    adjusted.gigabytes = max(0, estimate - previouslyRemoved.compactMap(\.gigabytes).reduce(0, +))
                }
                return adjusted
            }
    }

    private var ruleHolds: [CleanupOutcome] {
        let direct: [CleanupOutcome] = CleanupFixtures.ready.compactMap { item in
            guard !removed.contains(item.id), !holds.contains(where: { $0.id == item.id }) else { return nil }
            if item.kind == .worktree && appliedRules.keepsAtlasWorktrees {
                return CleanupOutcome(item: item, status: .held("Kept in Settings"))
            }
            let minimum = appliedRules.threshold(for: item.kind)
            guard let idle = CleanupFixtures.idleDays[item.id], idle < minimum else { return nil }
            return CleanupOutcome(item: item, status: .held("Idle \(idle) of \(minimum) days"))
        }
        let blocked = Set(direct.map(\.id)).union(holds.map(\.id))
        let covering = CleanupFixtures.ready.filter {
            !removed.contains($0.id) && !blocked.contains($0.id) && !$0.includes.isDisjoint(with: blocked)
        }
        return direct + covering.map { CleanupOutcome(item: $0, status: .held("Contains held caches")) }
    }

    func select(_ scenario: PreviewScenario) {
        guard !isBusy else { return }
        self.scenario = scenario
        scannedAt = scenario == .stale ? .now.addingTimeInterval(-172_800) : .now
        history = scenario == .empty ? [] : [CleanupFixtures.yesterday()]
        availableGB = 42.6
        appliedRules = rules
        holds = []
        removed = []
        clearSelection()
        show(.review)
    }

    func show(_ page: Page) {
        self.page = page
        selectedReceipt = nil
    }

    func showReceipt(_ receipt: SampleReceiptRecord) {
        page = .history
        selectedReceipt = receipt
    }

    func toggle(_ item: CleanupItem) {
        guard ready.contains(item) else { return }
        if skipped.remove(item.id) == nil { skipped.insert(item.id) }
    }

    func includeAll() { skipped.removeAll() }

    func usesCaches(for item: CleanupItem) -> Bool { cachesOnly.contains(item.id) }

    func hasCaches(for item: CleanupItem) -> Bool {
        candidates.contains { item.includes.contains($0.id) }
    }

    func useCaches(for item: CleanupItem) {
        guard ready.contains(item), hasCaches(for: item) else { return }
        cachesOnly.insert(item.id)
        skipped.subtract(item.includes)
    }

    func useWorktree(_ item: CleanupItem) {
        guard cachesOnly.remove(item.id) != nil else { return }
        skipped.remove(item.id)
    }

    func scan(reconnect: Bool = false, delay: Duration = .milliseconds(650)) async {
        guard !isBusy else { return }
        activity = .scanning
        defer { activity = nil }
        guard (try? await Task.sleep(for: delay)) != nil else { return }
        scannedAt = .now
        if scenario == .offline && !reconnect { return }
        if !scenario.canReview { scenario = .ready }
        appliedRules = rules
        clearSelection()
    }

    func clean(delay: Duration = .milliseconds(750)) async {
        let batch = included
        guard !isBusy, !batch.isEmpty else { return }
        activity = .cleaning
        defer { activity = nil }
        guard (try? await Task.sleep(for: delay)) != nil else { return }
        let before = availableGB
        let changed = batch.first { $0.kind == .worktree }?.id ?? batch.first?.id
        let results = batch.enumerated().map { index, item in
            CleanupOutcome(item: item, status: outcome(for: item, index: index, changed: item.id == changed))
        }
        let receipt = SampleReceiptRecord(
            date: .now, results: results, availableBefore: before, availableAfter: availableGB)
        history.insert(receipt, at: 0)
        scenario = .ready
        clearSelection()
        showReceipt(receipt)
    }

    private func clearSelection() {
        skipped = []
        cachesOnly = []
    }

    private func outcome(for item: CleanupItem, index: Int, changed: Bool) -> CleanupOutcome.Status {
        if scenario == .changed && changed {
            let status = CleanupOutcome.Status.held("Item now in use")
            holds.append(CleanupOutcome(item: item, status: status))
            return status
        }
        if index > 0 && scenario == .interrupted { return .notRun }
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
