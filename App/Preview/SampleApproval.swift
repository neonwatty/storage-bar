import Foundation

/// Immutable value captured by the button that displays the reviewed count.
struct SampleApproval: Identifiable {
    let id: UUID
    let session: UUID
    let plan: SamplePlan
    let scannedAt: Date
    let rules: SampleRules
    let items: [CleanupItem]
    var requestID: UUID?

    var targets: [SamplePlan.Target] {
        items.compactMap(plan.target(for:))
    }

    func isFresh(at now: Date) -> Bool {
        // Run the fixed fixture on a sample clock starting at its original observation.
        let elapsed = now.timeIntervalSince(scannedAt)
        return plan.report.isFresh(at: plan.report.observedAt.addingTimeInterval(elapsed))
    }

    func validate(
        against current: Self, latest: DailyStorageReport, now: Date
    ) throws(ApprovalDiagnostic.Reason) {
        guard session == current.session else { throw .sessionChanged }
        guard plan.fingerprint == current.plan.fingerprint, rules == current.rules else { throw .policyChanged }
        guard latest.complete else { throw .incomplete }
        guard plan.engine == current.plan.engine, scannedAt == current.scannedAt,
            plan.report.observationID == current.plan.report.observationID,
            latest.observationID == plan.report.observationID
        else { throw .reportChanged }
        guard isFresh(at: now) else { throw .stale }
        guard id == current.id, items == current.items, requestID == current.requestID else {
            throw .selectionChanged
        }
        guard !items.isEmpty else { throw .empty }
        let ids = items.map(\.id)
        let expected = targets
        let selected = Set(ids)
        guard plan.candidates.map(\.item.id).filter(selected.contains) == ids,
            expected.map(\.item) == items,
            items.count == 1 || !items.contains(where: { $0.imageID != nil }),
            expected.allSatisfy({ $0.action == "remove" && $0.item.includes.isDisjoint(with: ids) }),
            expected == current.targets
        else { throw .invalidTarget }
    }
}
