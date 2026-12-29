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

    let runner: (any CleanupRunner)?
    let isRoutine: Bool
    private(set) var cancelling = false
    private(set) var rescanning = false
    private(set) var progress = ""
    private var observed: FixtureSpace?
    @ObservationIgnored private var dailyRefresh = DailyRefresh()

    var available: String? {
        if runner != nil { return observed?.bytes.formatted(.byteCount(style: .file)) }
        return "\(simulation.availableGB.formatted(.number.precision(.fractionLength(1)))) GB"
    }

    init(plan: SamplePlan? = nil, fixtures: (any CleanupRunner)? = nil) {
        self.runner = fixtures
        isRoutine = false
        if fixtures != nil { history = [] }
        self.plan = plan
    }

    init(routine: CacheRunner) {
        runner = routine
        isRoutine = true
        history = []
    }

    func loadSample() async {
        guard plan == nil else { return }
        if runner != nil {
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
    private var simulation = CleanupSimulation()
    private(set) var scannedAt = Date.now

    private var appliedRules = SampleRules()
    private var skipped: Set<CleanupItem.ID> = [] { didSet { revision = UUID() } }
    private var cachesOnly: Set<CleanupItem.ID> = [] { didSet { revision = UUID() } }

    var canReview: Bool {
        scenario.canReview && !rulesChanged && plan?.report.complete == true
            && (!usesProjects || plan?.report.isFresh(at: .now) == true)
    }
    private var expiry: Task<Void, Never>?

    func expireIfNeeded(at date: Date) {
        if usesProjects, let plan, !plan.report.isFresh(at: date) { scenario = .stale }
    }
    private var selection: SampleSelection? {
        guard let plan, !isRoutine else { return nil }
        return SampleSelection(
            plan: plan, appliedRules: appliedRules, holds: simulation.holds, removed: simulation.removed)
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
        return (plan?.held ?? []) + simulation.holds + (selection?.ruleHolds ?? [])
    }

    private var candidates: [CleanupItem] {
        guard canReview, scenario != .empty else { return [] }
        // The worker already applied its effective policy. Sample rules must never override it.
        if isRoutine { return plan?.candidates.map(\.item) ?? [] }
        return selection?.candidates ?? []
    }

    func select(_ scenario: PreviewScenario) {
        guard !isBusy, runner == nil else { return }
        session = UUID()
        self.scenario = scenario
        scannedAt = scenario == .stale ? .now.addingTimeInterval(-172_800) : .now
        history = scenario == .empty ? [] : [CleanupFixtures.yesterday()]
        simulation = CleanupSimulation()
        appliedRules = rules
        clearSelection()
        show(.review)
    }

    func leaveSample() {
        if isRoutine {
            expiry?.cancel()
            plan = nil
            sampleUnavailable = false
        }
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
        defer { finishActivity() }
        guard (try? await Task.sleep(for: delay)) != nil else { return }
        if let runner { await refresh(runner) }
        if runner == nil { scannedAt = .now }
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
        guard !isRoutine || reviewed != nil, let current = review else { return }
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
                approval, current: current, latest: current.plan.report, now: .now, awaitJournal: runner != nil)
        else {
            if !current.isFresh(at: .now) { scenario = .stale }
            return
        }
        revision = UUID()
        activity = .cleaning
        defer { finishActivity() }
        if let runner {
            await execute(approval, current: current, runner: runner, delay: delay)
            return
        }
        guard (try? await Task.sleep(for: delay)) != nil else { return }
        guard session == approval.session else { return }
        let receipt = simulation.receipt(for: approval, scenario: scenario)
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
        progress = "Preparing…"
        do {
            let receipt = try await runner.execute(approval, current: current) {
                await self.recorder.consume(approval)
            } progress: { index in
                await self.recheck(index, total: approval.items.count, delay: delay)
            }
            progress = "Rescanning…"
            rescanning = true
            await refresh(runner)
            rescanning = false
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

    private func refresh(_ runner: any CleanupRunner, passive: Bool = false) async {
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
            clearSelection(skipping: dailyRefresh.exclusions(in: plan, passive: passive))
        } catch {
            plan = nil
            sampleUnavailable = true
        }
    }

    private func finishActivity() {
        activity = nil
        refreshForReport()
    }

    func refreshForReport(at date: Date? = nil) {
        guard isRoutine, let runner,
            dailyRefresh.needsScan(report: date, worker: plan?.report.observedAt, busy: isBusy)
        else { return }
        let excluded = Set(plan?.candidates.map(\.item.id) ?? []).subtracting(included.map(\.id))
        dailyRefresh.rememberSelection(in: plan, skipping: excluded)
        leaveSample()
        activity = .scanning
        Task {
            await refresh(runner, passive: true)
            finishActivity()
        }
    }

    private func clearSelection(skipping exclusions: Set<CleanupItem.ID> = []) {
        skipped = exclusions
        cachesOnly = []
    }
}
