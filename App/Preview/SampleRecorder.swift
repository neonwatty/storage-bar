import Foundation

/// In-memory only. Recording a batch and checking for replay are one main-actor operation.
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

    func record(_ approval: SampleApproval, current: SampleApproval, latest: DailyStorageReport, now: Date) -> Bool {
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

        log(ApprovalDiagnostic(id: approval.id, event: .created, reason: nil))
        attempts.append(approval)
        log(ApprovalDiagnostic(id: approval.id, event: .consumed, reason: nil))
        return true
    }
}
