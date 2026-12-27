import Testing

@testable import StorageBar

@MainActor
struct CleanupPreviewTests {
    @Test func readyBatchCountsWholeWorktreeOnce() {
        let preview = CleanupPreview()

        #expect(preview.included.map(\.id) == ["build", "checkout", "smoke", "image"])
        #expect(preview.held.count == 4)
    }

    @Test func skippingAWorktreeDoesNotSelectItsCaches() throws {
        let preview = CleanupPreview()
        let worktree = try #require(preview.ready.first { $0.kind == .worktree })

        preview.toggle(worktree)
        #expect(preview.included.map(\.id) == ["build", "smoke", "image"])

        preview.useCaches(for: worktree)
        #expect(preview.included.map(\.id) == ["build", "local", "dependencies", "smoke", "image"])

        preview.clean()
        #expect(preview.receipt.map(\.id) == ["build", "local", "dependencies", "smoke", "image"])
        #expect(preview.included.map(\.id) == ["checkout"])
    }

    @Test func aChangedTargetIsHeldWhenCleanupRuns() {
        let preview = CleanupPreview()
        preview.select(.changed)

        preview.clean()

        #expect(preview.receipt.first?.status == .held("Checkout in use"))
        #expect(preview.receipt.count { $0.status == .removed } == 3)
        #expect(preview.included.isEmpty)
    }

    @Test func anAlreadyRemovedTargetHasItsOwnOutcome() {
        let preview = CleanupPreview()
        preview.select(.alreadyRemoved)

        preview.clean()

        #expect(preview.receipt.first?.status == .alreadyRemoved)
        #expect(preview.receipt.count { $0.status == .removed } == 3)
    }

    @Test func aStaleOrIncompleteScanCannotBeCleaned() {
        let preview = CleanupPreview()
        for scenario in [PreviewScenario.stale, .offline] {
            preview.select(scenario)
            preview.clean()
            #expect(preview.included.isEmpty)
            #expect(preview.receipt.isEmpty)
        }
    }
}
