import Testing

@testable import StorageBar

@MainActor
struct CleanupPreviewTests {
    @Test func readyBatchCountsWholeWorktreeOnce() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())

        #expect(preview.included.map(\.id) == ["build", "checkout", "smoke", "image"])
        #expect(preview.held.count == 4)
    }

    @Test func skippingAWorktreeDoesNotSelectItsCaches() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())
        let worktree = try #require(preview.ready.first { $0.kind == .worktree })

        preview.toggle(worktree)
        #expect(preview.included.map(\.id) == ["build", "smoke", "image"])

        preview.useCaches(for: worktree)
        #expect(preview.included.map(\.id) == ["build", "local", "dependencies", "smoke", "image"])

        await preview.clean(delay: .zero)
        #expect(preview.selectedReceipt?.results.map(\.id) == ["build", "local", "dependencies", "smoke", "image"])
        #expect(preview.included.map(\.id) == ["checkout"])
        let remainder = try #require(preview.included.first?.gigabytes)
        #expect(abs(remainder - 2.8) < 0.001)
    }

    @Test func aChangedTargetIsHeldWhenCleanupRuns() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())
        preview.select(.changed)

        await preview.clean(delay: .zero)

        #expect(preview.selectedReceipt?.results.first { $0.id == "checkout" }?.status == .held("Item now in use"))
        #expect(preview.selectedReceipt?.results.count { $0.status == .removed } == 3)
        #expect(preview.included.isEmpty)
    }

    @Test func anAlreadyRemovedTargetHasItsOwnOutcome() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())
        preview.select(.alreadyRemoved)

        await preview.clean(delay: .zero)

        #expect(preview.selectedReceipt?.results.first?.status == .alreadyRemoved)
        #expect(preview.selectedReceipt?.results.count { $0.status == .removed } == 3)
        #expect(preview.history.count == 2)
    }

    @Test func aStaleOrIncompleteScanCannotCleanAndCanRecover() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())
        for scenario in [PreviewScenario.stale, .offline] {
            preview.select(scenario)
            await preview.clean(delay: .zero)
            #expect(preview.included.isEmpty)
            #expect(preview.selectedReceipt == nil)

            await preview.scan(delay: .zero)
            if scenario == .offline {
                #expect(!preview.canReview)
                await preview.scan(reconnect: true, delay: .zero)
            }
            #expect(preview.canReview)
            #expect(preview.ready.count == 4)
        }
    }

    @Test func editingRulesRequiresRescanAndMovesItemsToHeld() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())
        preview.rules.images = 31
        preview.rules.keepsAtlasWorktrees = true
        await preview.clean(delay: .zero)

        #expect(preview.rulesChanged)
        #expect(preview.selectedReceipt == nil)

        await preview.scan(delay: .zero)

        #expect(!preview.rulesChanged)
        #expect(preview.included.map(\.id) == ["build", "local", "dependencies", "smoke"])
        #expect(preview.held.first { $0.id == "checkout" }?.status == .held("Kept in Settings"))
        #expect(preview.held.first { $0.id == "image" }?.status == .held("Idle 30 of 31 days"))
    }

    @Test func anInterruptedBatchKeepsUnattemptedItemsAndRetainsBothReceipts() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())
        preview.select(.interrupted)
        await preview.clean(delay: .zero)

        #expect(
            preview.selectedReceipt?.results.map(\.status) == [
                .removed, .notRun("Interrupted"), .notRun("Interrupted"), .notRun("Interrupted")
            ])
        #expect(preview.included.map(\.id) == ["checkout", "smoke", "image"])
        preview.show(.history)
        #expect(preview.selectedReceipt == nil)
        await preview.clean(delay: .zero)
        #expect(preview.history.count == 3)
        #expect(preview.history[1].summary == "1 removed · 3 not run")
    }

    @Test func aFailedItemCanBeRetriedAndNeverIncreasesFreeSpace() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())
        preview.select(.failed)
        await preview.clean(delay: .zero)

        let receipt = try #require(preview.selectedReceipt)
        #expect(receipt.results.first?.status == .failed("Permission denied"))
        guard case .simulated(let before, let after) = receipt.space else {
            Issue.record("Expected simulated space")
            return
        }
        #expect(abs(after - before - 12.7) < 0.001)
        #expect(preview.included.map(\.id) == ["build"])
    }
}
