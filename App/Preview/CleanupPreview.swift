import Foundation
import Observation

@MainActor
@Observable
final class CleanupPreview {
    private(set) var plan: SamplePlan?
    private(set) var sampleUnavailable = false
    private var session = UUID()
    private var revision = UUID()
    let recorder = SampleRecorder()

    let fixtures: (any CleanupRunner)?
    private(set) var cancelling = false
    private(set) var progress = ""
    private var observed: FixtureSpace?

    var available: String {
        if fixtures != nil { return observed?.bytes.formatted(.byteCount(style: .file)) ?? "Unavailable" }
        return "\(availableGB.formatted(.number.precision(.fractionLength(1)))) GB"
    }

    init(plan: SamplePlan? = nil, fixtures: (any CleanupRunner)? = nil) {
        self.fixtures = fixtures
        if fixtures != nil { history = [] }
        self.plan = plan
    }

    func loadSample() async {
        guard plan == nil else { return }
        if fixtures != nil {
            await scan(delay: .zero)
            return
        }
        do {
            plan = try await SamplePlan.load()
        } catch {
            sampleUnavailable = true
        }
    }

    var rules = SampleRules() {
        didSet { if rules != oldValue { revision = UUID() } }
    }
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
    private var skipped: Set<CleanupItem.ID> = [] { didSet { revision = UUID() } }
    private var cachesOnly: Set<CleanupItem.ID> = [] { didSet { revision = UUID() } }

    var usesProjects: Bool { fixtures is CacheRunner }
    var isBusy: Bool { activity != nil }
    var canReview: Bool {
        scenario.canReview && !rulesChanged && plan?.report.complete == true
            && (!usesProjects || plan?.report.isFresh(at: .now) == true)
    }
    private var expiry: Task<Void, Never>?

    func expireIfNeeded(at date: Date) {
        if usesProjects, let plan, !plan.report.isFresh(at: date) { scenario = .stale }
    }
    private var selection: SampleSelection? {
        plan.map { SampleSelection(plan: $0, appliedRules: appliedRules, holds: holds, removed: removed) }
    }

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
        return (plan?.held ?? []) + holds + (selection?.ruleHolds ?? [])
    }

    private var candidates: [CleanupItem] {
        guard canReview, scenario != .empty else { return [] }
        return selection?.candidates ?? []
    }

    func select(_ scenario: PreviewScenario) {
        guard !isBusy, fixtures == nil else { return }
        session = UUID()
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

    func leaveSample() {
        session = UUID()
        clearSelection()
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
        if let fixtures { await refresh(fixtures) }
        if fixtures == nil { scannedAt = .now }
        if scenario == .offline && !reconnect { return }
        if !scenario.canReview { scenario = .ready }
        appliedRules = rules
        clearSelection()
    }

    var review: SampleApproval? {
        guard let plan else { return nil }
        return SampleApproval(
            id: revision, session: session, plan: plan, scannedAt: scannedAt, rules: rules, items: included)
    }

    func clean(reviewed: SampleApproval? = nil, delay: Duration = .milliseconds(750)) async {
        guard let current = review else { return }
        let approval = reviewed ?? current
        guard !isBusy else {
            recorder.reject(approval, reason: activity == .cleaning ? .duplicate : .reportChanged)
            return
        }
        guard !rulesChanged, scenario != .offline else {
            recorder.reject(approval, reason: rulesChanged ? .policyChanged : .incomplete)
            return
        }
        guard
            recorder.record(
                approval, current: current, latest: current.plan.report, now: .now, awaitJournal: fixtures != nil)
        else {
            if !current.isFresh(at: .now) { scenario = .stale }
            return
        }
        revision = UUID()
        activity = .cleaning
        defer { activity = nil }
        if let fixtures {
            await execute(approval, current: current, runner: fixtures, delay: delay)
            return
        }
        guard (try? await Task.sleep(for: delay)) != nil else { return }
        guard session == approval.session else { return }
        let batch = approval.items
        let before = availableGB
        let changed = batch.first { $0.kind == .worktree }?.id ?? batch.first?.id
        let results = batch.enumerated().map { index, item in
            CleanupOutcome(item: item, status: outcome(for: item, index: index, changed: item.id == changed))
        }
        let receipt = SampleReceiptRecord(
            id: approval.id, date: .now, results: results, space: .simulated(before: before, after: availableGB))
        history.insert(receipt, at: 0)
        scenario = .ready
        clearSelection()
        showReceipt(receipt)
    }

    func cancel() { cancelling = true }
}

extension CleanupPreview {
    private func execute(
        _ approval: SampleApproval, current: SampleApproval, runner: any CleanupRunner, delay: Duration
    ) async {
        cancelling = false
        do {
            let receipt = try await runner.execute(approval, current: current) {
                await self.recorder.consume(approval)
            } progress: { index in
                await self.recheck(index, total: approval.items.count, delay: delay)
            }
            await refresh(runner)
            if !history.contains(where: { $0.id == receipt.id }) { history.insert(receipt, at: 0) }
            showReceipt(receipt)
        } catch {
            if !recorder.attempts.contains(where: { $0.id == approval.id }) {
                recorder.reject(approval, reason: error as? ApprovalDiagnostic.Reason ?? .journalUnavailable)
            }
            plan = nil
            sampleUnavailable = true
        }
    }

    private func recheck(_ index: Int, total: Int, delay: Duration) async -> SampleRules? {
        progress = "Cleaning \(index + 1) of \(total)…"
        guard !cancelling, (try? await Task.sleep(for: delay)) != nil, !cancelling else { return nil }
        return rules
    }

    private func refresh(_ runner: any CleanupRunner) async {
        do {
            let snapshot = try await runner.scan()
            plan = snapshot.plan
            observed = snapshot.space
            history = snapshot.history
            sampleUnavailable = snapshot.plan == nil
            expiry?.cancel()
            if let plan {
                scannedAt = usesProjects ? plan.report.observedAt : .now
                if usesProjects {
                    scenario = .ready
                    expiry = expireAfterReviewWindow()
                }
            }
            clearSelection()
        } catch {
            plan = nil
            sampleUnavailable = true
        }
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
