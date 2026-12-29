import CryptoKit
import Darwin
import Foundation
import Testing

@testable import StorageBar

extension CacheRunnerTests {
    private var projection: URL { base.appending(path: "status.json") }

    @discardableResult
    private func send(
        _ id: UUID = UUID(), indices: [Int] = [0, 1], effects: [String]? = nil,
        age: Double = 90, digest: String? = nil
    ) throws -> Data {
        let source = try Data(contentsOf: projection)
        let fingerprint = SHA256.hash(data: source).map { String(format: "%02x", $0) }.joined()
        let deadline = Int64(Date.now.addingTimeInterval(age).timeIntervalSince1970 * 1000)
        let changes = effects ?? Array(repeating: "removeGeneratedOutput", count: indices.count)
        let fields: [Any] = [1, id.uuidString, deadline, digest ?? fingerprint, indices, changes]
        var message = try JSONSerialization.data(withJSONObject: fields)
        message.append(10)
        let file = open(base.appending(path: "review.fifo").path, O_WRONLY | O_NOFOLLOW | O_NONBLOCK)
        try #require(file >= 0)
        defer { close(file) }
        try FileHandle(fileDescriptor: file, closeOnDealloc: false).write(contentsOf: message)
        return message
    }

    private func receipt() throws -> [String: Any] {
        let json = try JSONSerialization.jsonObject(with: Data(contentsOf: projection))
        let status = try #require(json as? [String: Any])
        #expect(status["schemaVersion"] as? Int == 6)
        let rows = try #require(status["receipts"] as? [[String: Any]])
        #expect(rows.count == 1)
        return try #require(rows.first)
    }

    @MainActor
    @Test func onlyTheOwnerCanSelectAndConfirmTheRequestedItems() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner(plan())
        let runner = CacheRunner(base: base, scanner: scanner, routine: true, requests: true)
        let preview = CleanupPreview(routine: runner)
        await preview.loadSample()
        let both = try #require(preview.review)
        let request = UUID()
        try send(request, indices: [1])
        let observer = Task { await preview.monitorRequests() }
        defer { observer.cancel() }
        let limit = ContinuousClock.now.advanced(by: .seconds(2))
        while preview.pendingRequest == nil && ContinuousClock.now < limit {
            try await Task.sleep(for: .milliseconds(10))
        }
        #expect(preview.pendingRequest?.id == request)
        #expect(preview.included == both.items)
        #expect(preview.review?.requestID == nil)
        await preview.clean(delay: .zero)
        #expect(await scanner.dispatched.isEmpty)
        #expect(preview.recorder.attempts.isEmpty)
        preview.toggle(both.items[0])
        let selected = try #require(preview.review)
        #expect(selected.requestID == request)
        await preview.clean(reviewed: both, delay: .zero)
        #expect(await scanner.dispatched.isEmpty)
        await preview.clean(reviewed: selected, delay: .zero)
        await preview.clean(reviewed: selected, delay: .zero)
        #expect(await scanner.dispatched == [both.targets[1].target])
        #expect(preview.recorder.attempts.map(\.id) == [selected.id])
        #expect(preview.history.first?.requestID == request)
        let linked = try receipt()
        #expect(linked["requestID"] as? String == request.uuidString)
        #expect(linked["id"] as? String == selected.id.uuidString)
    }

    @Test(arguments: [1, 2])
    func expiredLinesCannotHideAFreshRequest(expired: Int) async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner(plan())
        let runner = CacheRunner(base: base, scanner: scanner, routine: true, requests: true)
        _ = try await runner.scan()
        var length = 0
        for _ in 0..<expired {
            length += try send(age: -1).count
        }
        let id = UUID()
        length += try send(id).count
        #expect((length > 512) == (expired == 2))
        #expect(await runner.request()?.id == id)
        #expect(await scanner.dispatched.isEmpty)
        #expect(try ReceiptJournal<CacheBatch>(base: base).history().isEmpty)
    }

    @Test func invalidOrdersEffectsAndStaleRequestsNeverAcquireAuthority() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner(plan())
        let runner = CacheRunner(base: base, scanner: scanner, routine: true, requests: true)
        _ = try await runner.scan()
        for indices in [[], [0, 0], [-1], [2], [1, 0]] {
            try send(indices: indices)
            #expect(await runner.request() == nil)
        }
        try send(indices: [0], effects: ["removeDependenciesRequireReinstall"])
        #expect(await runner.request() == nil)
        try send(age: -1)
        #expect(await runner.request() == nil)
        try send(age: 121)
        #expect(await runner.request() == nil)
        try send(digest: String(repeating: "c", count: 64))
        #expect(await runner.request() == nil)
        var forged = approval(scanner.plan)
        forged.requestID = UUID()
        await #expect(throws: ApprovalDiagnostic.Reason.selectionChanged) {
            try await runner.execute(forged, current: forged) {
                Issue.record("No owner-linked request exists.")
            } progress: { _ in
                nil
            }
        }
        #expect(await scanner.dispatched.isEmpty)
        #expect(try ReceiptJournal<CacheBatch>(base: base).history().isEmpty)
    }

    @Test func changedSelectionRulesAndReplayCannotDispatchARequest() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner(plan())
        let runner = CacheRunner(base: base, scanner: scanner, routine: true, requests: true)
        _ = try await runner.scan()
        let id = UUID()
        try send(id)
        #expect(await runner.request()?.id == id)
        var changed = approval(scanner.plan, skipFirst: true)
        changed.requestID = id
        await #expect(throws: ApprovalDiagnostic.Reason.selectionChanged) {
            try await runner.execute(changed, current: changed) {
            } progress: { _ in
                nil
            }
        }
        var current = approval(scanner.plan)
        current.requestID = id
        let result = try await runner.execute(current, current: current) {
        } progress: { _ in
            SampleRules(caches: 30)
        }
        #expect(result.results.map(\.status) == [.held("Rules changed"), .held("Rules changed")])
        _ = try await runner.scan()
        try send(id)
        #expect(await runner.request() == nil)
        var replay = approval(scanner.plan)
        replay.requestID = id
        await #expect(throws: ApprovalDiagnostic.Reason.duplicate) {
            try await runner.execute(replay, current: replay) {
            } progress: { _ in
                nil
            }
        }
        #expect(await scanner.dispatched.isEmpty)
        #expect(try receipt()["id"] as? String == current.id.uuidString)
    }

    private func submit(_ approval: SampleApproval, on runner: CacheRunner) async -> SampleReceiptRecord? {
        try? await runner.execute(approval, current: approval) {
        } progress: { _ in
            approval.rules
        }
    }

    @Test(arguments: [true, false])
    func anotherPublicationRetiresTheOldReaderAndItsPendingLink(pending: Bool) async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner(plan())
        let first = CacheRunner(base: base, scanner: scanner, routine: true, requests: true)
        let second = CacheRunner(base: base, scanner: try Scanner(plan()), routine: true, requests: true)
        _ = try await first.scan()
        let id = UUID()
        if pending {
            try send(id)
            #expect(await first.request()?.id == id)
        }
        _ = try await second.scan()
        if pending {
            var linked = approval(scanner.plan)
            linked.requestID = id
            #expect(await submit(linked, on: first) == nil)
        } else {
            try send(id)
            #expect(await first.request() == nil)
            #expect(await second.request()?.id == id)
        }
        #expect(await scanner.dispatched.isEmpty)
        #expect(try ReceiptJournal<CacheBatch>(base: base).history().isEmpty)
    }

    @Test func simultaneousOwnerAndRequestedBatchCanOnlyCommitOneEffect() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let source = try plan()
        let scanner = Scanner(source)
        let ordinary = CacheRunner(base: base, scanner: scanner, routine: true, requests: true)
        let requested = CacheRunner(base: base, scanner: scanner, routine: true, requests: true)
        _ = try await ordinary.scan()
        _ = try await requested.scan()
        let id = UUID()
        try send(id, indices: [1])
        #expect(await requested.request()?.id == id)
        let click = approval(source, skipFirst: true)
        var linked = approval(source, skipFirst: true)
        linked.requestID = id
        let reviewed = linked
        async let first = submit(click, on: ordinary)
        async let second = submit(reviewed, on: requested)
        let results = await [first, second].compactMap { $0 }
        #expect(results.count == 1)
        #expect(await scanner.dispatched == [source.candidates[1].target])
        let projected = try receipt()
        #expect(projected["id"] as? String == results.first?.id.uuidString)
        #expect(projected["requestID"] as? String == results.first?.requestID?.uuidString)
    }

    @Test func interruptedLinkedBatchRestoresCompletedResultsWithoutReplay() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let source = try plan()
        let scanner = Scanner(source)
        let initial = CacheRunner(base: base, scanner: scanner, routine: true, requests: true)
        _ = try await initial.scan()
        let id = UUID()
        try send(id)
        #expect(await initial.request()?.id == id)
        var batch = approval(source)
        batch.requestID = id
        do {
            let journal = try ReceiptJournal<CacheBatch>(base: base)
            var interrupted = CacheBatch(batch, base: base)
            try journal.begin(interrupted)
            interrupted.attempts[0].startedAt = .now
            try journal.update(interrupted)
            interrupted.attempts[0].finish(.removed)
            try journal.update(interrupted)
        }
        let reopened = CacheRunner(base: base, scanner: scanner, routine: true, requests: true)
        let restored = try await reopened.scan()
        let history = try #require(restored.history.first)
        #expect(history.requestID == id)
        #expect(history.results.map(\.status) == [.removed, .notRun("Interrupted")])
        let projected = try receipt()
        #expect(projected["requestID"] as? String == id.uuidString)
        #expect(projected["id"] as? String == history.id.uuidString)
        let rows = try #require(projected["results"] as? [[String: Any]])
        #expect(rows.compactMap { $0["status"] as? String } == ["removed", "notRun"])
        #expect(rows.compactMap { $0["target"] as? String } == batch.targets.map(\.target))
        #expect(await submit(batch, on: reopened) == nil)
        #expect(await scanner.dispatched.isEmpty)
    }

    @Test func normalProjectionOmitsFixtureLinksWhilePreservingHistory() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let source = try plan()
        let scanner = Scanner(source)
        let fixture = CacheRunner(base: base, scanner: scanner, routine: true, requests: true)
        _ = try await fixture.scan()
        let id = UUID()
        try send(id)
        #expect(await fixture.request()?.id == id)
        var batch = approval(source)
        batch.requestID = id
        #expect(await submit(batch, on: fixture)?.requestID == id)
        let ordinary = CacheRunner(base: base, scanner: scanner, routine: true)
        let restored = try await ordinary.scan()
        #expect(restored.history.first?.id == batch.id)
        let json = try JSONSerialization.jsonObject(with: Data(contentsOf: projection))
        let file = try #require(json as? [String: Any])
        #expect(file["schemaVersion"] as? Int == 5)
        let receipts = try #require(file["receipts"] as? [[String: Any]])
        #expect(receipts.first?["id"] as? String == batch.id.uuidString)
        #expect(receipts.first?["requestID"] == nil)
    }

    @Test func ordinaryRunnerDoesNotListenForRequests() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner(plan())
        let runner = CacheRunner(base: base, scanner: scanner, routine: true)
        _ = try await runner.scan()
        #expect(!FileManager.default.fileExists(atPath: base.appending(path: "review.fifo").path))
        #expect(await runner.request() == nil)
        var external = approval(scanner.plan)
        external.requestID = UUID()
        #expect(await submit(external, on: runner) == nil)
        #expect(await scanner.dispatched.isEmpty)
    }
}
