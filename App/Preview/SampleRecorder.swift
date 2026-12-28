import Foundation

/// Simulations consume immediately. With disposable caches the journal must commit the approval first.
@MainActor
final class SampleRecorder {
    private(set) var attempts: [SampleApproval] = []
    private let log: (ApprovalDiagnostic) -> Void

    init(log: @escaping (ApprovalDiagnostic) -> Void = ApprovalDiagnostic.record) {
        self.log = log
    }

    func reject(_ approval: SampleApproval, reason: ApprovalDiagnostic.Reason) {
        log(ApprovalDiagnostic(id: approval.id, event: .rejected, reason: reason))
    }

    func record(
        _ approval: SampleApproval, current: SampleApproval, latest: DailyStorageReport, now: Date,
        awaitJournal: Bool = false
    ) -> Bool {
        guard !attempts.contains(where: { $0.id == approval.id }) else {
            reject(approval, reason: .duplicate)
            return false
        }
        do {
            try approval.validate(against: current, latest: latest, now: now)
        } catch {
            reject(approval, reason: error)
            return false
        }

        if !awaitJournal { consume(approval) }
        return true
    }

    func consume(_ approval: SampleApproval) {
        log(ApprovalDiagnostic(id: approval.id, event: .created, reason: nil))
        attempts.append(approval)
        log(ApprovalDiagnostic(id: approval.id, event: .consumed, reason: nil))
    }
}
