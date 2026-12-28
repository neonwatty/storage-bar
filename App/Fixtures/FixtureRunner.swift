import Foundation

actor FixtureRunner {
    struct Snapshot: Sendable {
        let plan: SamplePlan?
        let space: FixtureSpace?
        let history: [SampleReceiptRecord]
    }

    typealias Removal = @Sendable (FixtureDisk, FixtureCache, FixtureIdentity) throws -> Void

    private let base: URL
    private let remove: Removal
    private var reviewed: (workspace: FixtureWorkspace, plan: SamplePlan)?

    init(
        base: URL = URL.applicationSupportDirectory.appending(path: "StorageBar/Disposable"),
        remove: @escaping Removal = { try $0.remove($1, matching: $2) }
    ) {
        self.base = base
        self.remove = remove
    }

    func scan() async throws -> Snapshot {
        let source = try await SamplePlan.load()
        let journal = try FixtureJournal(base: base)
        let history = try reconcile(journal)
        reviewed = nil
        let workspace = try? FixtureWorkspace.open(base: base, source: source, canCreate: history.isEmpty)
        if let workspace, let plan = try? workspace.scan(source, base: base) {
            reviewed = (workspace, plan)
        }
        // Even if the inventory is lost, the journal can still explain previous attempts.
        return Snapshot(plan: reviewed?.plan, space: FixtureSpace.measure(at: base), history: history.map(\.receipt))
    }

    /// One locked transaction per approval. A nil policy from the UI cancels the remaining items.
    func run(
        _ approval: SampleApproval, current: SampleApproval,
        consumed: @Sendable () async -> Void = {}, progress: @Sendable (Int) async -> SampleRules?
    ) async throws -> FixtureBatch {
        let journal = try FixtureJournal(base: base)
        _ = try reconcile(journal)
        guard let reviewed, approval.plan.candidates == reviewed.plan.candidates else {
            throw ApprovalDiagnostic.Reason.reportChanged
        }
        try approval.validate(against: current, latest: reviewed.plan.report, now: .now)
        var batch = try reviewed.workspace.batch(approval, base: base)
        try journal.begin(batch)
        self.reviewed = nil
        await consumed()
        let disk = FixtureDisk(base: base, workspace: batch.workspace)
        for index in batch.attempts.indices {
            guard let current = await progress(index), !Task.isCancelled else {
                for remaining in index..<batch.attempts.count {
                    batch.attempts[remaining].finish(.notRun("Cancelled"))
                }
                break
            }
            batch.attempts[index].state = .started
            batch.attempts[index].startedAt = .now
            try journal.update(batch)
            let status = perform(batch.attempts[index], disk: disk, approval: approval, current: current)
            batch.attempts[index].finish(status)
            try journal.update(batch)
        }
        batch.complete(at: base)
        try journal.update(batch)
        return batch
    }

    private func perform(
        _ attempt: FixtureAttempt, disk: FixtureDisk, approval: SampleApproval, current: SampleRules
    ) -> CleanupOutcome.Status {
        guard approval.rules == current else { return .held("Rules changed") }
        guard approval.isFresh(at: .now) else { return .held("Scan out of date") }
        do {
            guard let fresh = try disk.inspect(attempt.cache, matching: attempt.identity) else {
                return .alreadyRemoved
            }
            let idle = SampleRules.elapsedDays(since: fresh.lastActivity, at: .now)
            if let reason = current.hold(for: attempt.target, idleDays: idle) { return .held(reason) }
            guard fresh == attempt.identity else { return .held("Fixture changed") }
            try remove(disk, attempt.cache, attempt.identity)
        } catch FixtureDisk.Conflict.changed {
            return .held("Fixture changed")
        } catch FixtureDisk.Conflict.interrupted {
            return .unverified("Move interrupted")
        } catch {
            return .failed("Couldn’t remove fixture")
        }
        do {
            let remaining = try disk.inspect(attempt.cache, matching: attempt.identity)
            return remaining == nil ? .removed : .unverified("Still present")
        } catch {
            return .unverified("Couldn’t confirm removal")
        }
    }

    /// A missing directory alone cannot attribute a removal to the interrupted process.
    /// Inspect it once and record what is observable, without repeating the command.
    private func reconcile(_ journal: FixtureJournal) throws -> [FixtureBatch] {
        var batches = try journal.history()
        for index in batches.indices where batches[index].completedAt == nil {
            var batch = batches[index]
            let disk = FixtureDisk(base: base, workspace: batch.workspace)
            for item in batch.attempts.indices {
                let attempt = batch.attempts[item]
                switch attempt.state {
                case .pending:
                    batch.attempts[item].finish(.notRun("Interrupted"))
                case .started:
                    let reason: String
                    do {
                        let found = try disk.inspect(attempt.cache, matching: attempt.identity)
                        reason = found == nil ? "Absent after interruption" : "Present after interruption"
                    } catch {
                        reason = "Couldn’t check after interruption"
                    }
                    batch.attempts[item].finish(.unverified(reason))
                case .finished: continue
                }
            }
            batch.complete(at: base)
            try journal.update(batch)
            batches[index] = batch
        }
        return batches
    }
}
