import Foundation
import Testing

@testable import StorageBar

extension RoutineReviewTests {
    private var checkoutPath: String { "/private/tmp/storage-apply-abc123/fixture" }

    private func linkedInventory(
        mismatch: Bool = false, marked: Bool = true, enabled: Bool = true, held: Bool = false, unknown: Bool = false,
        sibling: Bool = false
    ) throws -> SamplePlan {
        let fixture = try #require(Bundle.main.url(forResource: "SamplePlan", withExtension: "json"))
        let data = try Data(contentsOf: fixture)
        let raw = try JSONSerialization.jsonObject(with: data)
        var json = try #require(raw as? [String: Any])
        let rows = try #require(json["entries"] as? [[String: Any]])
        var cache = rows[1]
        var checkout = rows[3]
        var identity = try #require(checkout["worktreeIdentity"] as? [String: String])
        var approval = try #require(cache["approval"] as? [String: String])
        let date = Date.now.addingTimeInterval(-120)
        let format = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
        json["observedAt"] = date.formatted(format)
        json["dockerHistory"] = ["engineId": "fixture", "observedAt": date.formatted(format)]
        json["worktreeRehearsal"] = marked
        approval["root"] = checkoutPath
        if unknown { cache["estimatedBytes"] = NSNull() }
        cache["approval"] = approval
        cache["target"] = checkoutPath + "/.next-local"
        cache["lastActivityAt"] = date.addingTimeInterval(-16 * 86_400).formatted(format)
        identity["branch"] = "refs/heads/fixture"
        identity["registrationId"] = "registration"
        if mismatch { identity["fingerprint"] = "changed" }
        checkout["activityKind"] = "human-or-unattributed"
        checkout["lastActivityAt"] = cache["lastActivityAt"]
        checkout["target"] = checkoutPath
        checkout["worktreeIdentity"] = identity
        if held {
            checkout["decision"] = "hold"
            checkout["reasons"] = ["Branch not published"]
        }
        var inventory = [checkout, cache]
        if sibling {
            let other = "/private/tmp/storage-apply-abc123/second project"
            identity["rootId"] = "sibling"
            identity["registrationId"] = "sibling-registration"
            identity["branch"] = "refs/heads/other"
            checkout["target"] = other
            checkout["worktreeIdentity"] = identity
            approval["root"] = other
            approval["rootId"] = "sibling"
            approval["targetId"] = "sibling-cache"
            cache["approval"] = approval
            cache["target"] = other + "/.next-local"
            inventory += [checkout, cache]
        }
        json["entries"] = inventory
        return try SamplePlan(cacheReport: JSONSerialization.data(withJSONObject: json), now: .now, worktrees: enabled)
    }

    private func worktreePreview(_ scanner: Scanner) -> CleanupPreview {
        CleanupPreview(routine: CacheRunner(base: base, scanner: scanner, routine: true, worktrees: true))
    }

    @Test func reportCannotEnableWorktreesOrChangeTheCoveredCheckout() throws {
        #expect(throws: (any Error).self) { try linkedInventory(enabled: false) }
        #expect(throws: (any Error).self) { try linkedInventory(marked: false) }
        #expect(throws: (any Error).self) { try linkedInventory(mismatch: true) }
        #expect(!PilotPermit.accepts(path: checkoutPath, batches: true))
        #expect(!PilotPermit.accepts(path: checkoutPath, worktrees: true))
        #expect(!PilotPermit.accepts(path: "/personal/fixture", batches: true, worktrees: true))
        #expect(PilotPermit.accepts(path: checkoutPath, batches: true, worktrees: true))
    }

    @Test(arguments: [true, false])
    func approvalIsBoundToWholeCheckoutOrItsCache(cachesOnly: Bool) async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([linkedInventory(), inventory([]), inventory([])])
        let preview = worktreePreview(scanner)
        await preview.loadSample()
        let parent = try #require(preview.ready.first)
        #expect(preview.ready.map(\.kind) == [.worktree])
        #expect(preview.readOnlyItems.isEmpty)
        #expect(parent.includes.count == 1)
        let whole = try #require(preview.review)
        preview.useCaches(for: parent)
        let caches = try #require(preview.review)
        #expect(caches.items.map(\.kind) == [.cache])
        if !cachesOnly { preview.useWorktree(parent) }
        let current = try #require(preview.review)
        await preview.clean(reviewed: cachesOnly ? whole : caches, delay: .zero)
        #expect(await scanner.paths.isEmpty)
        await preview.clean(reviewed: current, delay: .zero)
        let path = cachesOnly ? checkoutPath + "/.next-local" : checkoutPath
        #expect(await scanner.paths == [path])
        let relaunched = worktreePreview(scanner)
        await relaunched.loadSample()
        #expect(relaunched.history.first?.results.first?.cachePath == path)
        #expect(relaunched.history.first?.results.map(\.status) == [.removed])
        await relaunched.clean(reviewed: current, delay: .zero)
        #expect(await scanner.paths == [path])
    }

    @Test func statusDescribesBothExactSelectionsWithoutChangingTheReview() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let plan = try linkedInventory()
        let scanner = Scanner([plan])
        let preview = worktreePreview(scanner)
        await preview.loadSample()
        let url = base.appending(component: "status.json")
        let bytes = try Data(contentsOf: url)
        let json = try #require(try JSONSerialization.jsonObject(with: bytes) as? [String: Any])
        let candidates = try #require(json["candidates"] as? [[String: Any]])
        #expect(candidates.compactMap { $0["target"] as? String } == plan.candidates.map(\.target))
        #expect(candidates.first?["covered"] as? [String] == [checkoutPath + "/.next-local"])
        #expect(candidates.last?["covered"] == nil)
        #expect(preview.review?.targets.map(\.target) == [checkoutPath])
        preview.useCaches(for: try #require(preview.ready.first))
        #expect(preview.review?.targets.map(\.target) == [checkoutPath + "/.next-local"])
        #expect(try Data(contentsOf: url) == bytes)
        #expect(preview.history.isEmpty)
        #expect(await scanner.paths.isEmpty)
    }

    @Test(arguments: [true, false])
    func passiveRefreshCannotExpandCacheSelectionToItsParent(expired: Bool) async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([linkedInventory(), linkedInventory()])
        let preview = worktreePreview(scanner)
        await preview.loadSample()
        preview.useCaches(for: try #require(preview.ready.first))
        let caches = try #require(preview.review)
        if expired {
            preview.expireIfNeeded(at: .now.addingTimeInterval(86_401))
            #expect(preview.included.isEmpty)
        }
        preview.refreshForReport(at: .now.addingTimeInterval(-20))
        try await awaitScan(preview)
        #expect(preview.included == caches.items)
        #expect(preview.review?.id != caches.id)
        preview.includeAll()
        #expect(preview.included == caches.items)
        await preview.clean(reviewed: caches, delay: .zero)
        #expect(await scanner.paths.isEmpty)
    }

    @Test func mixedCheckoutAndCacheSectionsFollowApprovalOrder() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([linkedInventory(sibling: true), inventory([])])
        let preview = worktreePreview(scanner)
        await preview.loadSample()
        let sibling = try #require(preview.ready.last)
        preview.useCaches(for: sibling)
        let approval = try #require(preview.review)
        let sections = CleanupDetailRows.sections(preview.rows)
        #expect(sections.map(\.kind) == [.worktree, .cache])
        #expect(sections.flatMap(\.items).filter { $0.id != sibling.id } == approval.items)
        await preview.clean(reviewed: approval, delay: .zero)
        #expect(await scanner.paths == approval.targets.map(\.target))
    }

    @Test func heldRegistrationDoesNotProveFolderPresence() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([linkedInventory(), linkedInventory(held: true)])
        let preview = worktreePreview(scanner)
        await preview.loadSample()
        let approval = try #require(preview.review)
        await preview.clean(reviewed: approval, delay: .zero)
        let receipt = try #require(preview.selectedReceipt)
        #expect(preview.latestScanWarning(for: receipt) == "The latest scan lists a removed path again.")
    }

    @Test func unavailableChildCannotBeRemovedViaItsParent() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([linkedInventory(unknown: true)])
        let preview = worktreePreview(scanner)
        await preview.loadSample()
        #expect(preview.held.count == 2)
        #expect(preview.ready.isEmpty)
        let review = try #require(preview.review)
        #expect(review.items.isEmpty)
        await preview.clean(reviewed: review, delay: .zero)
        #expect(await scanner.paths.isEmpty)
    }

    @Test func heldWorktreeDoesNotHideIndependentlyEligibleOutput() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let preview = worktreePreview(try Scanner([linkedInventory(held: true)]))
        await preview.loadSample()
        #expect(preview.held.map(\.status) == [.held("Branch not published")])
        #expect(preview.ready.map(\.kind) == [.cache])
        #expect(preview.readOnlyItems.isEmpty)
    }
}
