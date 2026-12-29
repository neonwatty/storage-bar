import Foundation

actor CacheRunner: CleanupRunner {
    private let base: URL
    private let scanner: any CacheScanner
    private let singleUse: Bool
    private let routine: Bool
    private let worktrees: Bool
    private let containers: Bool
    private let images: Bool
    nonisolated let acceptsRequests: Bool
    private var inbox: ReviewInbox?
    private var reviewed: SamplePlan?
    private var reviewedHistory = Set<UUID>()

    init(
        base: URL = URL.applicationSupportDirectory.appending(path: "StorageBar/CacheProjects"),
        scanner: any CacheScanner, singleUse: Bool = false, routine: Bool = false,
        worktrees: Bool = false, containers: Bool = false, images: Bool = false, requests: Bool = false
    ) {
        self.base = base
        self.scanner = scanner
        self.singleUse = singleUse
        self.routine = routine
        self.worktrees = routine && !singleUse && worktrees
        self.containers = routine && !singleUse && containers && !worktrees
        self.images = self.containers && images
        self.acceptsRequests = routine && !singleUse && requests
    }

    func request() -> ReviewRequest? {
        guard let reviewed, reviewed.report.isFresh(at: ReviewClock.now) else { return nil }
        return inbox?.receive(plan: reviewed, now: .now)
    }

    func scan() async throws -> FixtureRunner.Snapshot {
        let journal = try ReceiptJournal<CacheBatch>(base: base)
        reviewed = nil
        inbox = nil
        // Keep the lock across the scanner suspension so a concurrent scan cannot
        // replace the scanner's observation while this one is being installed.
        defer { withExtendedLifetime(journal) {} }
        let history = try recover(journal)
        if routine { try CacheStatus(history: history, requests: acceptsRequests).publish(at: base) }
        if let plan = try? await scanner.scan(), isReviewable(plan) {
            reviewedHistory = Set(history.map(\.id))
            reviewed = routine ? available(plan, history: history) : plan
        }
        let space = FixtureSpace.measure(at: base)
        if routine {
            let status = try CacheStatus(history: history, plan: reviewed, space: space, requests: acceptsRequests)
            let bytes = try status.publish(at: base)
            if acceptsRequests, reviewed != nil {
                inbox = ReviewInbox(base: base, snapshot: bytes, history: history)
            }
        }
        return FixtureRunner.Snapshot(plan: reviewed, space: space, history: history)
    }

    func policySnapshot() async -> PolicySnapshot? {
        await (scanner as? any PolicyScanner)?.settings
    }

    func savePolicy(_ update: PilotPermit.PolicyEdit) async throws -> PolicySnapshot {
        guard routine, !singleUse, !worktrees, !containers, let scanner = scanner as? any PolicyScanner
        else { throw WorkerWire.Failure.incompatible }
        let journal = try ReceiptJournal<CacheBatch>(base: base)
        defer { withExtendedLifetime(journal) {} }
        // Retire the local review and its CLI projection before dispatch. A
        // lost save reply cannot revive them, even if the old rules return.
        reviewed = nil
        inbox = nil
        let history = try recover(journal)
        try CacheStatus(history: history, requests: acceptsRequests).publish(at: base)
        return try await scanner.save(update)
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
        if routine { try CacheStatus(history: history, requests: acceptsRequests).publish(at: base) }
        try journal.begin(batch)
        reviewed = nil
        inbox = nil
        await consumed()
        var pending = CleanupOutcome.Status.notRun("Cancelled")
        for index in batch.attempts.indices {
            guard let rules = await progress(index), !Task.isCancelled else { break }
            guard rules == approval.rules else {
                pending = .held("Rules changed")
                break
            }
            guard approval.plan.report.isFresh(at: ReviewClock.now) else {
                pending = .held("Scan out of date")
                break
            }
            batch.attempts[index].startedAt = ReviewClock.now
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
        if routine {
            try CacheStatus(history: [batch.receipt] + history, requests: acceptsRequests).publish(at: base)
        }
        return batch.receipt
    }

    private func checkHistory(_ approval: SampleApproval, history: [SampleReceiptRecord]) throws {
        if let request = approval.requestID {
            guard !history.contains(where: { $0.requestID == request }) else {
                throw ApprovalDiagnostic.Reason.duplicate
            }
            guard inbox?.check(approval, now: .now) == true else { throw ApprovalDiagnostic.Reason.selectionChanged }
        }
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
        let uncertain = history.flatMap(\.results).filter {
            if case .unverified = $0.status { return true }
            return false
        }
        let unavailable = Set(
            plan.candidates.filter {
                !PilotPermit.accepts(
                    path: $0.target, batches: routine, worktrees: worktrees, containers: containers, images: images)
                    || (!containers && $0.item.gigabytes == nil)
            }.map(\.item.id))
        var held = plan.held
        let choices = plan.candidates.filter { target in
            let reason: String
            if uncertain.contains(where: { Self.overlaps($0, target) }) {
                reason = "Check previous attempt"
            } else if unavailable.contains(target.item.id) || !target.item.includes.isDisjoint(with: unavailable) {
                reason = "Unavailable for cleanup"
            } else {
                return true
            }
            held.append(CleanupOutcome(item: target.item, status: .held(reason)))
            return false
        }
        return SamplePlan(disposable: plan, candidates: choices, held: held)
    }

    // A prior uncertain effect can involve a path absent in this scan.
    // Keep the enclosing checkout and any child of an uncertain checkout held.
    private static func overlaps(_ result: CleanupOutcome, _ target: SamplePlan.Target) -> Bool {
        if result.item.kind == .image {
            return result.item.imageID == nil || result.item.imageID == target.target
        }
        if result.item.kind == .container {
            return result.item.containerID == nil || result.item.containerID == target.target
        }
        guard let path = result.cachePath else { return true }
        return path == target.target || path.hasPrefix(target.target + "/") || target.target.hasPrefix(path + "/")
    }

    private func isReviewable(_ plan: SamplePlan) -> Bool {
        plan.report.complete && plan.report.isFresh(at: ReviewClock.now)
            && plan.candidates.allSatisfy {
                guard $0.action == "remove" else { return false }
                if images && $0.item.kind == .image {
                    return $0.item.imageID == $0.target && $0.item.imageReferences != nil
                }
                if containers { return $0.item.kind == .container && $0.item.containerID == $0.target }
                return $0.item.kind == .cache || (worktrees && $0.item.kind == .worktree)
            }
    }

    private func validate(_ approval: SampleApproval, current: SampleApproval) throws {
        guard let reviewed, reviewed.fingerprint == approval.plan.fingerprint,
            reviewed.engine == approval.plan.engine, reviewed.report.observedAt == approval.scannedAt,
            reviewed.candidates == approval.plan.candidates
        else { throw ApprovalDiagnostic.Reason.reportChanged }
        try approval.validate(against: current, latest: reviewed.report, now: ReviewClock.now)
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
            if routine { try CacheStatus(history: [], requests: acceptsRequests).publish(at: base) }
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
