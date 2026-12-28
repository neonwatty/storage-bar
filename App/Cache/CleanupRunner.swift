import Foundation

protocol CleanupRunner: Actor {
    func scan() async throws -> FixtureRunner.Snapshot
    func execute(
        _ approval: SampleApproval, current: SampleApproval,
        consumed: @Sendable () async -> Void, progress: @Sendable (Int) async -> SampleRules?
    ) async throws -> SampleReceiptRecord
}

extension FixtureRunner: CleanupRunner {
    func execute(
        _ approval: SampleApproval, current: SampleApproval,
        consumed: @Sendable () async -> Void, progress: @Sendable (Int) async -> SampleRules?
    ) async throws -> SampleReceiptRecord {
        try await run(approval, current: current, consumed: consumed, progress: progress).receipt
    }
}

protocol CacheScanner: Sendable {
    func scan() async throws -> SamplePlan
    func perform(_ approval: SampleApproval, index: Int) async throws -> CleanupOutcome.Status
}
