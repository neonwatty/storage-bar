import Foundation
import Testing

@testable import StorageBar

struct CacheRunnerTests {
    private actor Scanner: CacheScanner {
        let plan: SamplePlan
        let disconnect: Bool
        private(set) var dispatched: [String] = []
        private var offline = false

        init(_ plan: SamplePlan, disconnect: Bool = false) {
            self.plan = plan
            self.disconnect = disconnect
        }

        func scan() throws -> SamplePlan {
            if offline { throw CocoaError(.fileReadUnknown) }
            return plan
        }

        func perform(_ approval: SampleApproval, index: Int) throws -> CleanupOutcome.Status {
            dispatched.append(approval.targets[index].target)
            if disconnect {
                offline = true
                throw CocoaError(.fileReadUnknown)
            }
            return .removed
        }
    }

    private let base = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)

    private func report(observedAt: Date) throws -> Data {
        let url = try #require(Bundle.main.url(forResource: "SamplePlan", withExtension: "json"))
        let raw = try JSONSerialization.jsonObject(with: Data(contentsOf: url))
        var json = try #require(raw as? [String: Any])
        var engine = try #require(json["dockerHistory"] as? [String: Any])
        let stamp = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
        engine["observedAt"] = observedAt.formatted(stamp)
        json["dockerHistory"] = engine
        json["observedAt"] = observedAt.formatted(stamp)
        let entries = try #require(json["entries"] as? [[String: Any]])
        json["entries"] = entries.prefix(2).map { row in
            var entry = row
            entry["lastActivityAt"] = observedAt.addingTimeInterval(-20 * 86_400).formatted(stamp)
            return entry
        }
        return try JSONSerialization.data(withJSONObject: json)
    }

    private func plan(observedAt: Date = .now) throws -> SamplePlan {
        try SamplePlan(cacheReport: report(observedAt: observedAt), now: observedAt.addingTimeInterval(1))
    }

    private func approval(_ plan: SamplePlan, skipFirst: Bool = false) -> SampleApproval {
        SampleApproval(
            id: UUID(), session: UUID(), plan: plan, scannedAt: plan.report.observedAt, rules: SampleRules(),
            items: plan.candidates.dropFirst(skipFirst ? 1 : 0).map(\.item))
    }

    @Test func selectionPersistsBeforeDispatchAndCannotBeReplayed() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let plan = try plan()
        let scanner = Scanner(plan)
        let runner = CacheRunner(base: base, scanner: scanner)
        _ = try await runner.scan()
        let batch = approval(plan, skipFirst: true)
        let receipt = try await runner.execute(batch, current: batch) {
            let file = base.appending(path: "Receipts").appending(component: batch.id.uuidString + ".json")
            let bytes = try? Data(contentsOf: file)
            let stored = bytes.flatMap { try? JSONDecoder().decode(CacheBatch.self, from: $0) }
            #expect(stored?.attempts.map(\.target) == batch.targets)
            #expect(await scanner.dispatched.isEmpty)
        } progress: { _ in
            batch.rules
        }
        #expect(receipt.id == batch.id)
        #expect(receipt.results.map(\.status) == [.removed])
        let reopened = CacheRunner(base: base, scanner: scanner)
        let snapshot = try await reopened.scan()
        #expect(snapshot.history.first?.results == receipt.results)
        await #expect(throws: ApprovalDiagnostic.Reason.duplicate) {
            try await reopened.execute(batch, current: batch) {
            } progress: { _ in
                batch.rules
            }
        }
        #expect(await scanner.dispatched == batch.targets.map(\.target))
    }

    @Test func pilotRefusesMultipleCachesAndNewApprovalsAfterRelaunch() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let original = try plan()
        let scanner = Scanner(original)
        let runner = CacheRunner(base: base, scanner: scanner, singleUse: true)
        _ = try await runner.scan()
        let multiple = approval(original)
        await #expect(throws: ApprovalDiagnostic.Reason.invalidTarget) {
            try await runner.execute(multiple, current: multiple) {
                Issue.record("No approval should be consumed for multiple caches.")
            } progress: { _ in
                multiple.rules
            }
        }
        #expect(await scanner.dispatched.isEmpty)
        let first = approval(original, skipFirst: true)
        let receipt = try await runner.execute(first, current: first) {
        } progress: { _ in
            first.rules
        }
        #expect(receipt.results.map(\.status) == [.removed])
        #expect(await scanner.dispatched == first.targets.map(\.target))

        let fresh = try plan()
        let next = Scanner(fresh)
        let relaunched = CacheRunner(base: base, scanner: next, singleUse: true)
        let snapshot = try await relaunched.scan()
        #expect(snapshot.history.map(\.id) == [first.id])
        let second = approval(fresh, skipFirst: true)
        #expect(second.id != first.id)
        await #expect(throws: ApprovalDiagnostic.Reason.duplicate) {
            try await relaunched.execute(second, current: second) {
                Issue.record("A fresh ID must not reopen the pilot.")
            } progress: { _ in
                second.rules
            }
        }
        #expect(await next.dispatched.isEmpty)
    }

    @Test func cancellationBetweenItemsPreservesTheFirstOutcome() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let plan = try plan()
        let scanner = Scanner(plan)
        let runner = CacheRunner(base: base, scanner: scanner)
        _ = try await runner.scan()
        let batch = approval(plan)
        let receipt = try await runner.execute(batch, current: batch) {
        } progress: { index in
            index == 0 ? batch.rules : nil
        }
        #expect(receipt.results.map(\.status) == [.removed, .notRun("Cancelled")])
        #expect(await scanner.dispatched == [batch.targets[0].target])
    }

    @Test func staleScanAndChangedRulesNeverReachTheScanner() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let old = try plan(observedAt: Date.now.addingTimeInterval(-86_401))
        let stale = CacheRunner(base: base, scanner: Scanner(old))
        let staleSnapshot = try await stale.scan()
        #expect(staleSnapshot.plan == nil)

        let plan = try plan()
        let scanner = Scanner(plan)
        let runner = CacheRunner(base: base, scanner: scanner)
        _ = try await runner.scan()
        let batch = approval(plan)
        await #expect(throws: ApprovalDiagnostic.Reason.reportChanged) {
            let previous = approval(old)
            return try await runner.execute(previous, current: previous) {
            } progress: { _ in
                previous.rules
            }
        }
        let result = try await runner.execute(batch, current: batch) {
        } progress: { _ in
            SampleRules(caches: 30)
        }
        #expect(result.results.map(\.status) == [.held("Rules changed"), .held("Rules changed")])
        #expect(await scanner.dispatched.isEmpty)
    }

    @Test func failureDuringDispatchStopsTheBatchAndKeepsHistoryOffline() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let plan = try plan()
        let scanner = Scanner(plan, disconnect: true)
        let runner = CacheRunner(base: base, scanner: scanner)
        _ = try await runner.scan()
        let batch = approval(plan)
        let result = try await runner.execute(batch, current: batch) {
        } progress: { _ in
            batch.rules
        }
        #expect(result.results.map(\.status.title) == ["Unverified", "Not run"])
        let snapshot = try await runner.scan()
        #expect(snapshot.plan == nil)
        #expect(snapshot.history.first?.results == result.results)
        #expect(await scanner.dispatched == [batch.targets[0].target])
    }

    @Test func interruptedRequestsAreNeverRepeatedOnRelaunch() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let plan = try plan()
        let scanner = Scanner(plan)
        let batch = approval(plan)
        do {
            let journal = try ReceiptJournal<CacheBatch>(base: base)
            var record = CacheBatch(batch, base: base)
            try journal.begin(record)
            record.attempts[0].startedAt = .now
            try journal.update(record)
        }
        let runner = CacheRunner(base: base, scanner: scanner)
        let snapshot = try await runner.scan()
        let receipt = try #require(snapshot.history.first)
        #expect(receipt.results.map(\.status) == [.unverified("Interrupted during cleanup"), .notRun("Interrupted")])
        let reopened = try await runner.scan()
        #expect(reopened.history.count == 1)
        #expect(reopened.history.first?.results == receipt.results)
        #expect(await scanner.dispatched.isEmpty)
    }

    @Test func cachePathsRemainByteExactThroughSelection() throws {
        let observed = Date.now.addingTimeInterval(-2)
        let data = try report(observedAt: observed)
        let path = "/private/tmp/Project with spaces"
        let text = try #require(String(data: data, encoding: .utf8)).replacingOccurrences(of: "\\/", with: "/")
        let fixture = text.replacingOccurrences(of: "/fixtures/Atlas", with: path)
        let plan = try SamplePlan(cacheReport: Data(fixture.utf8), now: .now)
        #expect(plan.candidates.first?.target == path + "/menu-polish/.next")
        let traversal = fixture.replacingOccurrences(of: "menu-polish", with: "../other")
        #expect(throws: (any Error).self) { _ = try SamplePlan(cacheReport: Data(traversal.utf8), now: .now) }
    }

    @MainActor
    @Test func reviewedProjectsExpireEvenWithoutClickingClean() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let plan = try plan(observedAt: .now.addingTimeInterval(-60))
        let scanner = Scanner(plan)
        let preview = CleanupPreview(fixtures: CacheRunner(base: base, scanner: scanner))
        await preview.loadSample()
        #expect(preview.scannedAt == plan.report.observedAt)
        preview.expireIfNeeded(at: plan.report.observedAt.addingTimeInterval(86_400))
        #expect(preview.ready.count == 2)
        preview.expireIfNeeded(at: plan.report.observedAt.addingTimeInterval(86_401))
        #expect(preview.ready.isEmpty && !preview.canReview)
        #expect(preview.scenario == .stale)
        await preview.scan(delay: .zero)
        #expect(preview.ready.count == 2)
        #expect(preview.scenario == .ready)
        #expect(await scanner.dispatched.isEmpty)
    }

    @Test func staleOrMisdirectedScannerResponsesCannotConfirmRemoval() async throws {
        let data = try report(observedAt: .now.addingTimeInterval(-5))
        let scanner = ProjectScanner { request in
            ProjectScanner.Reply(
                requestID: request.requestID, error: nil, report: data, token: UUID().uuidString,
                target: "/other/.next", status: "removed")
        }
        let reviewed = try await scanner.scan()
        let batch = approval(reviewed)
        await #expect(throws: (any Error).self) { try await scanner.perform(batch, index: 0) }
        let other = try await scanner.scan()
        #expect(other.report.observationID != reviewed.report.observationID)
        await #expect(throws: ApprovalDiagnostic.Reason.reportChanged) { try await scanner.perform(batch, index: 0) }
    }
}
