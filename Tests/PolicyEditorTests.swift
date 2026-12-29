import Darwin
import Foundation
import Testing

@testable import StorageBar

@MainActor
struct PolicyEditorTests {
    private let base = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)

    private actor Worker {
        let report: Data
        let paths: [String]
        var revision = 0
        var rules = PilotPermit.PolicyRules(generatedDays: 7, worktreeDays: 7, stoppedDays: 7, protectedPaths: [])
        var lostReply = false
        private(set) var attempts = 0

        init() throws {
            let fixtures = CacheRunnerTests()
            report = try fixtures.report(observedAt: .now.addingTimeInterval(-1))
            paths = try fixtures.plan().candidates.map(\.target)
        }

        func loseNextReply() { lostReply = true }

        private var snapshot: PolicySnapshot {
            PolicySnapshot(
                schemaVersion: 1, configFingerprint: String(repeating: String(revision), count: 64), editable: rules,
                humanOrUnattributedDays: max(14, rules.generatedDays), builtInProtectedPaths: ["/fixtures/keep"],
                imageReviewDays: 30, choices: paths)
        }

        private func scan() throws -> Data {
            let object = try JSONSerialization.jsonObject(with: report)
            var data = try #require(object as? [String: Any])
            data["reviewPolicy"] = ["configFingerprint": snapshot.configFingerprint, "liveCodex": true]
            let rows = try #require(data["entries"] as? [[String: Any]])
            data["entries"] = rows.map { row in
                guard let path = row["target"] as? String, rules.protectedPaths.contains(path) else { return row }
                var held = row
                held["decision"] = "hold"
                held["reasons"] = ["Generated path is noncanonical or overlaps protected data or a checkout"]
                held["estimatedBytes"] = NSNull()
                held.removeValue(forKey: "approval")
                return held
            }
            return try JSONSerialization.data(withJSONObject: data)
        }

        func exchange(_ request: ProjectScanner.Request) throws -> ProjectScanner.Reply {
            var report: Data?
            var token: String?
            switch request.operation {
            case .scan:
                report = try scan()
                token = UUID().uuidString
            case .savePolicy(let edit):
                try #require(edit.expected == snapshot.configFingerprint)
                rules = edit.editable
                revision += 1
                if lostReply {
                    lostReply = false
                    throw WorkerWire.Failure.disconnected
                }
            case .perform:
                attempts += 1
                throw WorkerWire.Failure.incompatible
            }
            return ProjectScanner.Reply(
                requestID: request.requestID, error: nil, report: report, token: token,
                target: nil, status: nil, policy: snapshot)
        }
    }

    private func preview(_ worker: Worker, requests: Bool = false) -> CleanupPreview {
        let scanner = ProjectScanner(policyEnabled: true) { try await worker.exchange($0) }
        let runner = CacheRunner(base: base, scanner: scanner, routine: true, requests: requests)
        return CleanupPreview(routine: runner, policyEnabled: true)
    }

    private func expectRetiredStatus(requests: Bool) throws {
        let status = try Data(contentsOf: base.appending(component: "status.json"))
        let json = try #require(JSONSerialization.jsonObject(with: status) as? [String: Any])
        #expect(json["schemaVersion"] as? Int == (requests ? 6 : 5))
        #expect(json["review"] is NSNull)
        #expect(json["observedAt"] is NSNull)
        #expect((json["candidates"] as? [Any])?.isEmpty == true)
        if requests {
            let writer = open(base.appending(component: "review.fifo").path, O_WRONLY | O_NOFOLLOW | O_NONBLOCK)
            let failure = errno
            if writer >= 0 { close(writer) }
            #expect(writer == -1 && failure == ENXIO)
        }
    }

    @Test(arguments: [true, false])
    func rulesRetireReviewAndPublishedStatusUntilRescan(requests: Bool) async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let worker = try Worker()
        let review = preview(worker, requests: requests)
        let workspace = ReviewWorkspace(sample: CleanupPreview(), routine: review, sampleLaunch: false)
        workspace.show(.reports)
        #expect(workspace.active === review && !workspace.allowsDailyReports)
        await review.loadSample()
        let editor = try #require(review.policy)
        let original = try #require(editor.saved)
        let prior = try #require(review.review)
        #expect(review.ready.count == 2)
        editor.generatedDays = 16
        #expect(editor.humanDays == 16 && editor.draft.worktreeDays == 16)
        editor[protecting: "/outside"] = true
        #expect(editor.draft.protectedPaths.isEmpty)
        editor.cancel()
        #expect(!editor.changed)
        editor[protecting: original.choices[0]] = true
        editor.draft.stoppedDays = 12
        await editor.save()
        #expect(review.rulesChanged && !review.canReview)
        #expect(workspace.eligibleCount(reportCount: 2) == 0)
        try expectRetiredStatus(requests: requests)
        await review.clean(reviewed: prior, delay: .zero)
        await review.scan(delay: .zero)
        #expect(review.ready.map(\.name) == [".next-local"])
        try expectProtectedCache(original.choices[0], in: review)
        #expect(editor.draft.stoppedDays == 12)
        editor.draft = original.editable
        await editor.save()
        let reopened = preview(worker, requests: requests)
        await reopened.loadSample()
        #expect(reopened.policy?.saved?.editable == original.editable)
        #expect(reopened.policy?.saved?.configFingerprint != original.configFingerprint)
        #expect(reopened.ready.count == 2)
        await reopened.clean(reviewed: prior, delay: .zero)
        #expect(await worker.attempts == 0)
    }

    private func expectProtectedCache(_ path: String, in review: CleanupPreview) throws {
        let reason = "Generated path is noncanonical or overlaps protected data or a checkout"
        #expect(review.held.map(\.status) == [.held(reason)])
        let published = try Data(contentsOf: base.appending(component: "status.json"))
        let result = try #require(JSONSerialization.jsonObject(with: published) as? [String: Any])
        let held = try #require(result["held"] as? [[String: Any]])
        #expect(held.compactMap { $0["target"] as? String } == [path])
        #expect(held.compactMap { $0["reason"] as? String } == [reason])
    }

    @Test func aLostSaveReplyNeedsNewEvidenceBeforeShowingRulesOrCandidates() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let worker = try Worker()
        let review = preview(worker, requests: true)
        await review.loadSample()
        let editor = try #require(review.policy)
        await worker.loseNextReply()
        editor.generatedDays = 10
        await editor.save()
        #expect(editor.uncertain && editor.saved == nil)
        try expectRetiredStatus(requests: true)
        #expect(review.ready.isEmpty && !review.canReview)
        await review.scan(delay: .zero)
        #expect(editor.saved?.editable.generatedDays == 10)
        #expect(editor.saved?.editable.worktreeDays == 10)
        #expect(!editor.uncertain && !editor.requiresScan && review.canReview)
        #expect(await worker.attempts == 0)
    }

    @Test func relaunchWithoutWorkerStillRecoversHistory() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try RoutineReviewTests.Scanner([RoutineReviewTests().inventory(["build"])])
        let original = CleanupPreview(routine: CacheRunner(base: base, scanner: scanner, routine: true))
        await original.loadSample()
        let approval = try #require(original.review)
        await original.clean(reviewed: approval, delay: .zero)
        #expect(original.history.map(\.id) == [approval.id])

        let runner = CacheRunner(base: base, scanner: scanner, routine: true)
        let reopened = CleanupPreview(routine: runner, policyEnabled: true)
        await reopened.loadSample()
        #expect(reopened.sampleUnavailable && !reopened.canReview && reopened.ready.isEmpty)
        #expect(reopened.history.map(\.id) == [approval.id])
        await reopened.clean(reviewed: approval, delay: .zero)
        #expect(await scanner.paths.count == 1)
    }

    @Test func ordinaryProjectScannersCannotWritePolicy() async throws {
        let worker = try Worker()
        let scanner = ProjectScanner { try await worker.exchange($0) }
        let scan = try await scanner.scan()
        #expect(await scanner.settings == nil)
        let edit = PilotPermit.PolicyEdit(
            expected: scan.fingerprint,
            editable: .init(generatedDays: 7, worktreeDays: 7, stoppedDays: 8, protectedPaths: []))
        await #expect(throws: WorkerWire.Failure.incompatible) { try await scanner.save(edit) }
        #expect(await worker.revision == 0)
        #expect(!CleanupPreview(routine: CacheRunner(scanner: scanner, routine: true)).hasSettings)
    }
}
