import Foundation
import Testing

@testable import StorageBar

@MainActor
struct ImageReviewTests {
    private let base = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)
    private let fixture = ImageFixture()

    private func status() throws -> [String: Any] {
        let bytes = try Data(contentsOf: base.appending(component: "status.json"))
        let raw = try JSONSerialization.jsonObject(with: bytes)
        return try #require(raw as? [String: Any])
    }

    private func review(_ worker: Worker) -> CleanupPreview {
        let scanner = ProjectScanner(containers: true, imageClock: ImageReviewClock(fixture.binding)) {
            try await worker.exchange($0)
        }
        return CleanupPreview(
            routine: CacheRunner(base: base, scanner: scanner, routine: true, containers: true, images: true))
    }

    @Test func imageSelectionBindsAllReferencesAndLeavesTheSiblingAlone() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let worker = Worker(fixture, [.pair, .sibling, .sibling], status: "removed")
        let preview = review(worker)
        await preview.loadSample()
        #expect(preview.ready.map(\.imageID) == [fixture.base, fixture.sibling])
        preview.includeAll()
        #expect(preview.included.isEmpty)
        let image = try #require(preview.ready.first)
        #expect(image.imageReferences?.tags == fixture.tags)
        #expect(image.imageReferences?.digests == fixture.digests)
        #expect(image.gigabytes == nil)
        let ready = try #require(status()["candidates"] as? [[String: Any]])
        #expect(ready.first?["tags"] as? [String] == fixture.tags)
        #expect(ready.first?["digests"] as? [String] == fixture.digests)
        #expect(ready.first?["estimatedBytes"] is NSNull)
        #expect(ready.first?["layers"] == nil)
        preview.toggle(try #require(preview.ready.last))
        preview.toggle(image)
        let cancelled = try #require(preview.review)
        #expect(cancelled.targets.map(\.target) == [fixture.base])
        preview.cancelImageReview(cancelled.id)
        await preview.clean(reviewed: cancelled, delay: .zero)
        #expect(preview.history.isEmpty)
        #expect(await worker.paths.isEmpty)
        let approval = try #require(preview.review)
        #expect(approval.targets.first?.proof["layers"] == fixture.layer)
        await preview.clean(reviewed: approval, delay: .zero)
        let receipt = try #require(preview.selectedReceipt)
        #expect(receipt.results == [CleanupOutcome(item: image, status: .removed)])
        #expect(preview.ready.map(\.imageID) == [fixture.sibling])
        #expect(preview.latestScanWarning(for: receipt) == nil)
        let file = try status()
        #expect(file["schemaVersion"] as? Int == 5)
        let records = try #require(file["receipts"] as? [[String: Any]])
        let results = try #require(records.first?["results"] as? [[String: Any]])
        #expect(results.first?["target"] as? String == fixture.base)
        #expect(results.first?["digests"] as? [String] == fixture.digests)
        #expect(results.first?["tags"] as? [String] == fixture.tags)
        let relaunched = review(worker)
        await relaunched.loadSample()
        #expect(relaunched.history.first?.results == receipt.results)
        await relaunched.clean(reviewed: approval, delay: .zero)
        #expect(await worker.paths == [fixture.base])
    }

    @Test func imageConfirmationTracksTheCapturedRequestWhileTheScanStaysFresh() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let worker = Worker(fixture, [.pair], status: "removed")
        let preview = review(worker)
        await preview.loadSample()
        preview.toggle(try #require(preview.ready.first))
        let initial = try #require(preview.review)
        let ordinary = ImageConfirmation(preview: preview, approval: initial)
        #expect(ordinary.canConfirm)
        let now = Date.now
        let expiry = Int64(now.addingTimeInterval(90).timeIntervalSince1970 * 1000)
        let fields: [Any] = [1, UUID().uuidString, expiry, "digest", [0], ["removeImageAndReferences"]]
        let message = try JSONSerialization.data(withJSONObject: fields)
        preview.pendingRequest = try ReviewRequest(message: message, digest: "digest", plan: initial.plan, now: now)
        #expect(!ordinary.canConfirm)
        let linked = try #require(preview.review)
        let sheet = ImageConfirmation(preview: preview, approval: linked)
        #expect(sheet.canConfirm)
        preview.pendingRequest = nil
        #expect(preview.review?.id == linked.id)
        #expect(!sheet.canConfirm)
        await preview.clean(reviewed: linked, delay: .zero)
        #expect(await worker.paths.isEmpty)
        #expect(preview.history.isEmpty)
    }

    @Test func relaunchBeforeClockRefreshPreservesTheInterruptedAttemptTimeline() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let worker = Worker(fixture, [.pair], status: "removed")
        let initial = review(worker)
        await initial.loadSample()
        initial.toggle(try #require(initial.ready.first))
        let approval = try #require(initial.review)
        let started = Date.now.addingTimeInterval(30 * 86_400)
        do {
            let journal = try ReceiptJournal<CacheBatch>(base: base)
            var batch = CacheBatch(approval, base: base)
            try journal.begin(batch)
            batch.attempts[0].startedAt = started
            try journal.update(batch)
        }
        let reopened = review(worker)
        await reopened.loadSample()
        let journal = try ReceiptJournal<CacheBatch>(base: base)
        let recovered = try #require(journal.history().first)
        let outcome = try #require(recovered.attempts.first?.result)
        #expect(outcome.status == .unverified("Interrupted during cleanup"))
        #expect(outcome.date >= started)
        let completed = try #require(recovered.completedAt)
        #expect(completed >= started)
        #expect(completed >= outcome.date)
        #expect(await worker.paths.isEmpty)
    }

    @Test func newReferenceInvalidatesThePairedRescanAndPreservesTheHold() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let worker = Worker(fixture, [.referenced], status: "held")
        let preview = review(worker)
        await preview.loadSample()
        let approval = try #require(preview.review)
        #expect(approval.targets.map(\.target) == [fixture.sibling])
        await preview.clean(reviewed: approval, delay: .zero)
        let receipt = try #require(preview.selectedReceipt)
        #expect(receipt.summary == "1 held")
        #expect(receipt.results.first?.status == .held("Scan again to review this image"))
        #expect(preview.latestScanWarning(for: receipt) == "Latest scan unavailable")
        let file = try status()
        #expect(file["observedAt"] is NSNull)
        #expect((file["candidates"] as? [Any])?.isEmpty == true)
        #expect((file["held"] as? [Any])?.isEmpty == true)
        let records = try #require(file["receipts"] as? [[String: Any]])
        let results = try #require(records.first?["results"] as? [[String: Any]])
        #expect(results.first?["target"] as? String == fixture.sibling)
        #expect(results.first?["status"] as? String == "held")
    }

    @Test func referencedImageStaysOutOfReadyOnAnIndependentScan() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let preview = review(Worker(fixture, [.referenced], status: "held"))
        await preview.loadSample()
        #expect(preview.ready.map(\.imageID) == [fixture.sibling])
        #expect(preview.held.last?.item.imageID == fixture.base)
        #expect(preview.held.last?.status == .held("Referenced by a container"))
        let rows = try #require(status()["held"] as? [[String: Any]])
        #expect(rows.last?["target"] as? String == fixture.base)
        #expect(rows.last?["tags"] == nil)
    }

    @Test(arguments: ["requiresForce", "partialImage", "partialImageRequiresForce", "lost", "contradictory"])
    func failureDetailsSurviveRelaunchWithoutReplaying(_ failure: String) async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let force = failure == "requiresForce"
        let status = force ? "held" : failure == "contradictory" ? "removed" : "unverified"
        let worker = Worker(fixture, [.pair], status: status, detail: failure)
        let preview = review(worker)
        await preview.loadSample()
        preview.toggle(try #require(preview.ready.first))
        let approval = try #require(preview.review)
        await preview.clean(reviewed: approval, delay: .zero)
        let receipt = try #require(preview.selectedReceipt)
        #expect(preview.latestScanWarning(for: receipt) == "Latest scan unavailable")
        #expect(receipt.summary == (force ? "1 held" : "1 unverified"))
        if force { #expect(receipt.results.first?.status.detail == "Removal requires force") }
        if failure == "partialImage" {
            #expect(receipt.results.first?.status.detail?.hasPrefix("Partial removal") == true)
        }
        if failure == "partialImageRequiresForce" {
            #expect(
                receipt.results.first?.status.detail
                    == "Some tags were removed. Docker refused to continue without force.")
        }
        let retry = Worker(fixture, [.pair], status: "removed")
        let relaunched = review(retry)
        await relaunched.loadSample()
        #expect(relaunched.history.first?.results == receipt.results)
        if !force {
            #expect(relaunched.held.first?.item.imageID == fixture.base)
            #expect(relaunched.ready.map(\.imageID) == [fixture.sibling])
        }
        await relaunched.clean(reviewed: approval, delay: .zero)
        #expect(await retry.paths.isEmpty)
    }

    private actor Worker {
        let fixture: ImageFixture
        private var scenes: [ImageFixture.Scene]
        private let status: String
        private let detail: String?
        private(set) var paths = [String]()

        init(_ fixture: ImageFixture, _ scenes: [ImageFixture.Scene], status: String, detail: String? = nil) {
            self.fixture = fixture
            self.scenes = scenes
            self.status = status
            self.detail = detail
        }

        func exchange(_ request: ProjectScanner.Request) async throws -> ProjectScanner.Reply {
            switch request.operation {
            case .scan:
                guard !scenes.isEmpty else { throw WorkerWire.Failure.disconnected }
                try await Task.sleep(for: .milliseconds(3))
                return ProjectScanner.Reply(
                    requestID: request.requestID, error: nil, report: try fixture.report(scenes.removeFirst()),
                    token: UUID().uuidString, target: nil, status: nil)
            case .savePolicy: throw WorkerWire.Failure.incompatible
            case .perform(_, _, let targets, let index):
                #expect(index == 0 && targets.count == 1)
                paths.append(contentsOf: targets)
                if detail == "lost" { throw WorkerWire.Failure.disconnected }
                return ProjectScanner.Reply(
                    requestID: request.requestID, error: nil, report: nil, token: nil,
                    target: targets[index], status: status, detail: detail)
            }
        }
    }
}
