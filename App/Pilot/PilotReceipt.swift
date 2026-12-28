import Foundation

/// Keep the journal's original result. Only a later complete scan can corroborate it.
struct PilotReceipt {
    let record: SampleReceiptRecord
    let path: String?
    let status: CleanupOutcome.Status
    private(set) var isHistorical = false

    init(_ record: SampleReceiptRecord, report: DailyStorageReport? = nil, fromHistory: Bool = false) {
        self.record = record
        let prefix = "generated-output:remove:"
        guard record.results.count == 1, let result = record.results.first,
            result.id.hasPrefix(prefix), result.item.kind == .cache,
            PilotPermit.accepts(path: String(result.id.dropFirst(prefix.count)))
        else {
            path = nil
            status = .unverified("The receipt has no valid cache path.")
            return
        }
        let target = String(result.id.dropFirst(prefix.count))
        path = target
        switch result.status {
        case .removed, .alreadyRemoved:
            guard case .observed(_, let after) = record.space, let report, report.complete, report.isFresh(at: .now),
                report.observedAt >= (after?.date ?? record.date)
            else {
                status = .unverified("A new scan is needed to confirm the result.")
                return
            }
            if report.entries.contains(where: { $0.target.utf8.elementsEqual(target.utf8) }) {
                status = .unverified("The path is still in the scan.")
            } else if report.confirmedPilotID == record.id {
                status = result.status
            } else if fromHistory && report.confirmedPilotID == nil {
                isHistorical = true
                status = .unverified(
                    result.status == .removed ? "Worker reported removal." : "Worker found the folder already gone.")
            } else {
                status = .unverified("The scan could not confirm this attempt.")
            }
        case .held:
            status = .held("The final check stopped removal.")
        case .unverified:
            status = .unverified("The worker could not confirm removal.")
        case .failed, .notRun:
            status = result.status
        }
    }
}
