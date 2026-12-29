import Foundation
import Testing

@testable import StorageBar

extension CacheRunnerTests {
    @Test func competingReviewCannotRetryAnUncertainRemoval() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let source = try plan()
        let first = CacheRunner(base: base, scanner: Scanner(source, disconnect: true), routine: true)
        let peer = Scanner(source)
        let second = CacheRunner(base: base, scanner: peer, routine: true)
        _ = try await first.scan()
        _ = try await second.scan()
        let batch = approval(source, skipFirst: true)
        let competing = approval(source, skipFirst: true)
        _ = try await first.execute(batch, current: batch) {
        } progress: { _ in
            batch.rules
        }
        await #expect(throws: ApprovalDiagnostic.Reason.reportChanged) {
            try await second.execute(competing, current: competing) {
            } progress: { _ in
                competing.rules
            }
        }
        #expect(await peer.dispatched.isEmpty)
    }

    @Test func routinePreservesHistoryAndHoldsUncertainTargetsOnNextScan() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let first = try plan()
        let lost = CacheRunner(base: base, scanner: Scanner(first, disconnect: true), routine: true)
        _ = try await lost.scan()
        let batch = approval(first, skipFirst: true)
        _ = try await lost.execute(batch, current: batch) {
        } progress: { _ in
            batch.rules
        }

        let latest = try plan()
        let runner = CacheRunner(base: base, scanner: Scanner(latest), routine: true)
        let current = try await runner.scan()
        let next = try #require(current.plan)
        #expect(next.held.map(\.id) == batch.items.map(\.id))
        #expect(next.candidates.count == 1)
        let newBatch = approval(next)
        let receipt = try await runner.execute(newBatch, current: newBatch) {
        } progress: { _ in
            newBatch.rules
        }
        #expect(receipt.results.map(\.status) == [.removed])
        let again = try await runner.scan()
        #expect(Set(again.history.map(\.id)) == [batch.id, newBatch.id])
        await #expect(throws: ApprovalDiagnostic.Reason.duplicate) {
            try await runner.execute(newBatch, current: newBatch) {
            } progress: { _ in
                newBatch.rules
            }
        }
    }
}
