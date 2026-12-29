import Foundation

actor CacheRunner: CleanupRunner {
    private let base: URL
    private let scanner: any CacheScanner
    private let singleUse: Bool
    private let routine: Bool
    private let worktrees: Bool
    private var reviewed: SamplePlan?
    private var reviewedHistory = Set<UUID>()

    init(
        base: URL = URL.applicationSupportDirectory.appending(path: "StorageBar/CacheProjects"),
        scanner: any CacheScanner, singleUse: Bool = false, routine: Bool = false,
        worktrees: Bool = false
    ) {
        self.base = base
        self.scanner = scanner
        self.singleUse = singleUse
        self.routine = routine
        self.worktrees = routine && !singleUse && worktrees
    }

    func scan() async throws -> FixtureRunner.Snapshot {
        let journal = try ReceiptJournal<CacheBatch>(base: base)
        reviewed = nil
        // Keep the lock across the scanner suspension so a concurrent scan cannot
        // replace the scanner's observation while this one is being installed.
        defer { withExtendedLifetime(journal) {} }
        let history = try recover(journal)
        if routine { try CacheStatus(history: history).publish(at: base) }
        if let plan = try? await scanner.scan(), isReviewable(plan) {
            reviewedHistory = Set(history.map(\.id))
            reviewed = routine ? available(plan, history: history) : plan
        }
        let space = FixtureSpace.measure(at: base)
        if routine { try CacheStatus(history: history, plan: reviewed, space: space).publish(at: base) }
        return FixtureRunner.Snapshot(plan: reviewed, space: space, history: history)
    }

    func execute(
        _ approval: SampleApproval, current: SampleApproval, consumed: @Sendable () async -> Void,
        progress: @Sendable (Int) async -> SampleRules?
    ) async throws -> SampleReceiptRecord {
        let journal = try ReceiptJournal<CacheBatch>(base: base)
        let history = try recover(journal)
        try checkHistory(approval, history: history)
        try validate(approval, current: current)
        var batch = CacheBatch(approval, base: base)
        defer { withExtendedLifetime(journal) {} }
        if routine { try CacheStatus(history: history).publish(at: base) }
        try journal.begin(batch)
        reviewed = nil
        await consumed()
        var pending = CleanupOutcome.Status.notRun("Cancelled")
        for index in batch.attempts.indices {
            guard let rules = await progress(index), !Task.isCancelled else { break }
            guard rules == approval.rules else {
                pending = .held("Rules changed")
                break
            }
            guard approval.plan.report.isFresh(at: .now) else {
                pending = .held("Scan out of date")
                break
            }
            batch.attempts[index].startedAt = .now
            try journal.update(batch)
            let status = await perform(approval, index: index)
            batch.attempts[index].finish(status)
            try journal.update(batch)
            switch status {
            case .removed, .held, .alreadyRemoved: continue
            case .unverified, .failed, .notRun: pending = .notRun("Cleanup stopped")
            }
            break
        }
        batch.complete(at: base, pending: pending)
        try journal.update(batch)
        if routine { try CacheStatus(history: [batch.receipt] + history).publish(at: base) }
        return batch.receipt
    }

    private func checkHistory(_ approval: SampleApproval, history: [SampleReceiptRecord]) throws {
        if singleUse {
            guard history.isEmpty else { throw ApprovalDiagnostic.Reason.duplicate }
            guard approval.targets.count == 1, let target = approval.targets.first,
                PilotPermit.accepts(path: target.target)
            else { throw ApprovalDiagnostic.Reason.invalidTarget }
        }
        guard !history.contains(where: { $0.id == approval.id }) else { throw ApprovalDiagnostic.Reason.duplicate }
        // A second process can finish (or lose a reply) after this review.
        // Check again while owning the same lock used to publish the new batch.
        if routine {
            guard reviewedHistory == Set(history.map(\.id)),
                available(approval.plan, history: history).candidates == approval.plan.candidates
            else { throw ApprovalDiagnostic.Reason.reportChanged }
        }
    }

    private func available(_ plan: SamplePlan, history: [SampleReceiptRecord]) -> SamplePlan {
        let uncertain = Set(
            history.flatMap(\.results).compactMap { result -> String? in
                if case .unverified = result.status { return result.id }
                return nil
            })
        // An uncertain parent blocks its children, and an uncertain child blocks the whole checkout.
        let unsafe = plan.candidates.reduce(into: uncertain) { blocked, target in
            if !target.item.includes.isDisjoint(with: uncertain) { blocked.insert(target.item.id) }
            if uncertain.contains(target.item.id) { blocked.formUnion(target.item.includes) }
        }
        var held = plan.held
        let choices = plan.candidates.filter { target in
            let reason: String
            let permitted = PilotPermit.accepts(path: target.target, batches: routine, worktrees: worktrees)
            if unsafe.contains(target.item.id) {
                reason = "Check previous attempt"
            } else if !permitted || target.item.gigabytes == nil {
                reason = "Unavailable for cleanup"
            } else {
                return true
            }
            held.append(CleanupOutcome(item: target.item, status: .held(reason)))
            return false
        }
        return SamplePlan(disposable: plan, candidates: choices, held: held)
    }

    private func isReviewable(_ plan: SamplePlan) -> Bool {
        plan.report.complete && plan.report.isFresh(at: .now)
            && plan.candidates.allSatisfy {
                ($0.item.kind == .cache || (worktrees && $0.item.kind == .worktree)) && $0.action == "remove"
            }
    }

    private func validate(_ approval: SampleApproval, current: SampleApproval) throws {
        guard let reviewed, reviewed.fingerprint == approval.plan.fingerprint,
            reviewed.engine == approval.plan.engine, reviewed.report.observedAt == approval.scannedAt,
            reviewed.candidates == approval.plan.candidates
        else { throw ApprovalDiagnostic.Reason.reportChanged }
        try approval.validate(against: current, latest: reviewed.report, now: .now)
        let selected = Set(approval.items.map(\.id))
        guard reviewed.candidates.filter({ selected.contains($0.item.id) }) == approval.targets else {
            throw ApprovalDiagnostic.Reason.invalidTarget
        }
    }

    private func perform(_ approval: SampleApproval, index: Int) async -> CleanupOutcome.Status {
        do {
            return try await scanner.perform(approval, index: index)
        } catch {
            return .unverified("Scanner did not confirm cleanup")
        }
    }

    private func recover(_ journal: ReceiptJournal<CacheBatch>) throws -> [SampleReceiptRecord] {
        do {
            return try restore(journal)
        } catch {
            if routine { try CacheStatus(history: []).publish(at: base) }
            throw error
        }
    }

    private func restore(_ journal: ReceiptJournal<CacheBatch>) throws -> [SampleReceiptRecord] {
        var batches = try journal.history()
        for index in batches.indices where batches[index].completedAt == nil {
            batches[index].complete(at: base)
            try journal.update(batches[index])
        }
        return batches.map(\.receipt)
    }
}
