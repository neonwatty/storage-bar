import Foundation

extension CleanupPreview {
    /// Only observe requests while Quick Review is visible. Keep the owner's
    /// existing selection, including exclusions from any previous review.
    func monitorRequests() async {
        guard isRoutine, let runner = runner as? CacheRunner, runner.acceptsRequests else { return }
        while !Task.isCancelled {
            let request = await runner.request()
            guard !Task.isCancelled, !isBusy else { return }
            if request?.observation == plan?.report.observationID {
                pendingRequest = request
            } else {
                pendingRequest = nil
            }
            guard (try? await Task.sleep(for: .milliseconds(500))) != nil else { return }
        }
    }

    var review: SampleApproval? {
        guard let plan else { return nil }
        var value = SampleApproval(
            id: revision, session: session, plan: plan, scannedAt: scannedAt, rules: rules, items: included)
        if let pendingRequest, pendingRequest.matches(value, now: .now) { value.requestID = pendingRequest.id }
        return value
    }
}
