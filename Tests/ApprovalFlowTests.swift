import Foundation
import Testing

@testable import StorageBar

@MainActor
struct ApprovalFlowTests {
    @Test func sixIndependentTargetsCanBeReducedToFourAndRestored() async throws {
        let plan = try await Self.independentTargets()
        let preview = CleanupPreview(plan: plan)
        let all = preview.included
        #expect(all.map(\.id) == ["build", "local", "dependencies", "checkout", "smoke", "image"])
        let checkout = try #require(all.first { $0.id == "checkout" })
        let build = try #require(all.first { $0.id == "build" })

        preview.toggle(checkout)
        preview.toggle(build)
        let four = preview.included
        #expect(four.map(\.id) == ["local", "dependencies", "smoke", "image"])
        let partialReview = try #require(preview.review)
        preview.includeAll()
        #expect(preview.included == all)

        await preview.clean(reviewed: partialReview, delay: .zero)
        #expect(preview.recorder.attempts.isEmpty)
        await preview.clean(delay: .zero)
        let full = try #require(preview.recorder.attempts.first)
        #expect(full.items == all)
        #expect(full.targets.map(\.item) == all)

        let subset = CleanupPreview(plan: plan)
        subset.toggle(checkout)
        subset.toggle(build)
        await subset.clean(delay: .zero)
        #expect(subset.recorder.attempts.first?.targets.map(\.item) == four)
        #expect(subset.selectedReceipt?.results.map(\.item) == four)
    }

    private nonisolated static func independentTargets() async throws -> SamplePlan {
        let url = try #require(Bundle.main.url(forResource: "SamplePlan", withExtension: "json"))
        let data = try Data(contentsOf: url)
        let decoded = try JSONSerialization.jsonObject(with: data)
        var fixture = try #require(decoded as? [String: Any])
        var entries = try #require(fixture["entries"] as? [[String: Any]])
        let index = try #require(entries.firstIndex { $0["sampleID"] as? String == "checkout" })
        var proof = try #require(entries[index]["worktreeIdentity"] as? [String: String])
        proof["rootId"] = "1:13:4"
        entries[index]["worktreeIdentity"] = proof
        entries[index]["target"] = "/fixtures/Atlas/other"
        entries[index]["name"] = "other"
        fixture["entries"] = entries
        return try SamplePlan(fixture: JSONSerialization.data(withJSONObject: fixture))
    }

    @Test func skipsAndRestoresTargetsBeforeApprovingOnlyTheDisplayedItems() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())
        let checkout = try #require(preview.ready.first { $0.kind == .worktree })
        let build = try #require(preview.ready.first { $0.id == "build" })
        let original = preview.included
        #expect(original.map(\.id) == ["build", "checkout", "smoke", "image"])

        preview.toggle(checkout)
        preview.toggle(build)
        #expect(preview.included.map(\.id) == ["smoke", "image"])
        preview.toggle(build)
        #expect(preview.included.map(\.id) == ["build", "smoke", "image"])
        preview.includeAll()
        #expect(preview.included == original)

        preview.useCaches(for: checkout)
        preview.useWorktree(checkout)
        #expect(preview.included == original)
        preview.toggle(build)
        let reviewed = preview.included
        #expect(reviewed.map(\.id) == ["checkout", "smoke", "image"])
        #expect(reviewed.map(\.gigabytes) == [12.8, 0.8, nil])

        await preview.clean(delay: .zero)
        #expect(preview.recorder.attempts.count == 1)
        #expect(preview.recorder.attempts.first?.items == reviewed)
        #expect(preview.selectedReceipt?.results.map(\.item) == reviewed)
        #expect(preview.included.map(\.id) == ["build"])
    }

    @Test func cachesOnlyAndRemainingCheckoutRequireSeparateApprovals() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())
        let checkout = try #require(preview.ready.first { $0.kind == .worktree })
        preview.useCaches(for: checkout)
        let reviewed = preview.included
        #expect(reviewed.map(\.id) == ["build", "local", "dependencies", "smoke", "image"])
        #expect(reviewed.map(\.gigabytes) == [8.4, 3.1, 6.9, 0.8, nil])

        await preview.clean(delay: .zero)
        let first = try #require(preview.recorder.attempts.first)
        #expect(first.items == reviewed)
        #expect(preview.selectedReceipt?.results.map(\.item) == reviewed)

        preview.show(.review)
        let remainder = preview.included
        #expect(remainder.map(\.id) == ["checkout"])
        let estimate = try #require(remainder.first?.gigabytes)
        #expect(abs(estimate - 2.8) < 0.001)

        await preview.clean(delay: .zero)
        #expect(preview.recorder.attempts.count == 2)
        for approval in preview.recorder.attempts {
            #expect(approval.targets.map(\.item) == approval.items)
        }
        #expect(preview.recorder.attempts.last?.id != first.id)
        #expect(preview.recorder.attempts.last?.items == remainder)
        #expect(preview.selectedReceipt?.results.map(\.item) == remainder)
        #expect(preview.recorder.attempts.first?.items == reviewed)
    }

    @Test func emptySelectionProducesNeitherAnAttemptNorAReceipt() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())
        let previousHistory = preview.history.map(\.id)
        for item in preview.included { preview.toggle(item) }
        #expect(preview.included.isEmpty)

        await preview.clean(delay: .zero)
        #expect(preview.recorder.attempts.isEmpty)
        #expect(preview.selectedReceipt == nil)
        #expect(preview.history.map(\.id) == previousHistory)
    }

    @Test func simultaneousClicksProduceOneAttemptAndOneReceipt() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())
        let reviewed = preview.included
        let historyCount = preview.history.count
        async let first: Void = preview.clean(delay: .milliseconds(20))
        async let second: Void = preview.clean(delay: .milliseconds(20))
        _ = await (first, second)

        #expect(preview.recorder.attempts.count == 1)
        #expect(preview.recorder.attempts.first?.items == reviewed)
        #expect(preview.history.count == historyCount + 1)
        #expect(preview.selectedReceipt?.results.map(\.item) == reviewed)
    }

    @Test func ruleEditBlocksApprovalUntilRescanRebuildsTheSelection() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())
        preview.rules.keepsAtlasWorktrees = true
        await preview.clean(delay: .zero)
        #expect(preview.recorder.attempts.isEmpty)
        #expect(!preview.canReview)

        await preview.scan(delay: .zero)
        let reviewed = preview.included
        #expect(reviewed.map(\.id) == ["build", "local", "dependencies", "smoke", "image"])
        await preview.clean(delay: .zero)
        #expect(preview.recorder.attempts.count == 1)
        #expect(preview.recorder.attempts.first?.items == reviewed)
        #expect(preview.selectedReceipt?.results.map(\.item) == reviewed)
    }
}
