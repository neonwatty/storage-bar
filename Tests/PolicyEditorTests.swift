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
            data["entries"] = rows.filter { !rules.protectedPaths.contains($0["target"] as? String ?? "") }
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

    private func preview(_ worker: Worker) -> CleanupPreview {
        let scanner = ProjectScanner(policyEnabled: true) { try await worker.exchange($0) }
        let runner = CacheRunner(base: base, scanner: scanner, routine: true)
        return CleanupPreview(routine: runner, policyEnabled: true)
    }

    @Test func rulesRetireReviewAndPublishedStatusUntilRescan() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let worker = try Worker()
        let review = preview(worker)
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
        let status = try Data(contentsOf: base.appending(component: "status.json"))
        let json = try #require(JSONSerialization.jsonObject(with: status) as? [String: Any])
        #expect((json["ready"] as? [Any])?.isEmpty == true)
        await review.clean(reviewed: prior, delay: .zero)
        await review.scan(delay: .zero)
        #expect(review.ready.map(\.name) == [".next-local"])
        #expect(editor.draft.stoppedDays == 12)
        editor.draft = original.editable
        await editor.save()
        let reopened = preview(worker)
        await reopened.loadSample()
        #expect(reopened.policy?.saved?.editable == original.editable)
        #expect(reopened.policy?.saved?.configFingerprint != original.configFingerprint)
        #expect(reopened.ready.count == 2)
        await reopened.clean(reviewed: prior, delay: .zero)
        #expect(await worker.attempts == 0)
    }

    @Test func aLostSaveReplyNeedsNewEvidenceBeforeShowingRulesOrCandidates() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let worker = try Worker()
        let review = preview(worker)
        await review.loadSample()
        let editor = try #require(review.policy)
        await worker.loseNextReply()
        editor.generatedDays = 10
        await editor.save()
        #expect(editor.uncertain && editor.saved == nil)
        #expect(review.ready.isEmpty && !review.canReview)
        await review.scan(delay: .zero)
        #expect(editor.saved?.editable.generatedDays == 10)
        #expect(editor.saved?.editable.worktreeDays == 10)
        #expect(!editor.uncertain && !editor.requiresScan && review.canReview)
        #expect(await worker.attempts == 0)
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
