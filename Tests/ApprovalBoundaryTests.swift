import Foundation
import Testing

@testable import StorageBar

@MainActor
struct ApprovalBoundaryTests {
    @Test func recorderConsumesOnlyOnceAndCorrelatesSafeDiagnostics() async throws {
        let plan = try await SamplePlan.load()
        let preview = CleanupPreview(plan: plan)
        let reviewed = try #require(preview.review)
        var events: [ApprovalDiagnostic] = []
        let recorder = SampleRecorder { events.append($0) }
        let now = reviewed.scannedAt
        #expect(recorder.record(reviewed, current: reviewed, latest: plan.report, now: now))
        #expect(!recorder.record(reviewed, current: reviewed, latest: plan.report, now: now))
        #expect(recorder.attempts.count == 1)
        #expect(events.map(\.event) == [.created, .consumed, .rejected])
        #expect(events.map(\.reason) == [nil, nil, .duplicate])
        #expect(events.allSatisfy { $0.id == reviewed.id && !$0.message.contains("/fixtures") })
        #expect(reviewed.targets.map(\.item.id) == ["build", "checkout", "smoke", "image"])
        #expect(reviewed.targets.allSatisfy { $0.action == "remove" })
        #expect(reviewed.targets[1].proof["rootId"] == "1:3:1")
        #expect(reviewed.targets[2].proof["id"] == String(repeating: "a", count: 64))
    }

    @Test func freshnessUsesTheScannerBoundary() async throws {
        let plan = try await SamplePlan.load()
        let reviewed = try #require(CleanupPreview(plan: plan).review)
        for offset in [-0.001, 86_400.001, 86_400] {
            let recorder = SampleRecorder()
            let now = reviewed.scannedAt.addingTimeInterval(offset)
            let accepted = recorder.record(reviewed, current: reviewed, latest: plan.report, now: now)
            #expect(accepted == (offset == 86_400))
        }
    }

    @Test func changingAndRestoringStateCannotResurrectAReviewedButton() async throws {
        let preview = try await CleanupPreview(plan: SamplePlan.load())
        let initial = try #require(preview.review)
        let item = try #require(initial.items.first)
        preview.toggle(item)
        preview.toggle(item)
        await preview.clean(reviewed: initial, delay: .zero)

        let beforePolicy = try #require(preview.review)
        preview.rules.caches += 1
        preview.rules.caches -= 1
        await preview.clean(reviewed: beforePolicy, delay: .zero)

        let beforeRefresh = try #require(preview.review)
        await preview.scan(delay: .zero)
        await preview.clean(reviewed: beforeRefresh, delay: .zero)

        let beforeSwitch = try #require(preview.review)
        preview.leaveSample()
        await preview.clean(reviewed: beforeSwitch, delay: .zero)
        #expect(preview.recorder.attempts.isEmpty)
        #expect(preview.selectedReceipt == nil)
        await preview.clean(delay: .zero)
        #expect(preview.recorder.attempts.count == 1)
    }

    @Test func reportModeCannotAuthorizeEvenTheSameFixtureOrAnOlderFallback() async throws {
        let plan = try await SamplePlan.load()
        let approval = try #require(CleanupPreview(plan: plan).review)
        let file = try #require(Bundle.main.url(forResource: "SamplePlan", withExtension: "json"))
        let bytes = try Data(contentsOf: file)
        let report = try DailyStorageReport.decode(bytes)
        let partial = try DailyStorageReport.decode(
            Data(
                try fixture().replacing("\"issues\": []", with: "\"issues\": [\"offline\"]")
                    .utf8)
        )
        let snapshot = ReportSnapshot(
            daily: partial, lastCompleteDaily: report, manual: nil, supportsManualScan: false, dailyFailure: nil)
        #expect(snapshot.report?.complete == true)
        let latest = try #require(snapshot.latest)
        var reasons: [ApprovalDiagnostic.Reason?] = []
        let recorder = SampleRecorder { reasons.append($0.reason) }
        for input in [report, latest] {
            #expect(!recorder.record(approval, current: approval, latest: input, now: .now))
        }
        #expect(reasons == [.reportChanged, .incomplete])
        #expect(recorder.attempts.isEmpty)
        #expect(try Data(contentsOf: file) == bytes)
    }

    @Test func samePathReplacementPolicyAndEngineChangesRequireReview() async throws {
        let plan = try await SamplePlan.load()
        let approved = try #require(CleanupPreview(plan: plan).review)
        let source = try fixture()
        for (old, new) in [
            ("1:3:1", "1:3:2"), ("fixture-engine", "replacement-engine"),
            (plan.fingerprint, String(repeating: "c", count: 64))
        ] {
            let replacement = try SamplePlan(fixture: Data(source.replacing(old, with: new).utf8))
            let changed = SampleApproval(
                id: approved.id, session: approved.session, plan: replacement, scannedAt: approved.scannedAt,
                rules: approved.rules, items: approved.items)
            let recorder = SampleRecorder()
            #expect(!recorder.record(approved, current: changed, latest: replacement.report, now: .now))
            #expect(recorder.attempts.isEmpty)
        }
    }

    @Test func invalidEvidenceAndAmbiguousIdentitiesAreRejected() throws {
        let original = try fixture()
        for (old, new) in [
            ("1:4:1", ""), ("\"sampleID\": \"local\"", "\"sampleID\": \"build\""),
            ("/fixtures/Atlas/menu-polish/.next", "/fixtures/Atlas/preview-18/.next-local"),
            ("\"resource\": \"container\"", "\"resource\": \"unknown\"")
        ] {
            #expect(throws: ApprovalDiagnostic.Reason.invalidTarget) {
                try SamplePlan(fixture: Data(original.replacing(old, with: new).utf8))
            }
        }
    }

    @Test func heldStopDuplicateAndOverlappingItemsCannotEnterABatch() async throws {
        let stopped = try fixture().replacing("\"action\": \"remove\"", with: "\"action\": \"stop\"")
        let stoppedPlan = try SamplePlan(fixture: Data(stopped.utf8))
        #expect(stoppedPlan.candidates.isEmpty)
        let plan = try await SamplePlan.load()
        let initial = try #require(CleanupPreview(plan: plan).review)
        let item = try #require(initial.items.first)
        let held = try #require(plan.held.first?.item)
        for invalid in [[held], [item, item], plan.candidates.map(\.item), Array(initial.items.reversed())] {
            let approval = SampleApproval(
                id: UUID(), session: initial.session, plan: plan, scannedAt: initial.scannedAt,
                rules: initial.rules, items: invalid)
            let recorder = SampleRecorder()
            #expect(!recorder.record(approval, current: approval, latest: plan.report, now: .now))
            #expect(recorder.attempts.isEmpty)
        }
    }

    @Test func checkoutCannotCoverAHeldCache() throws {
        let source = try fixture()
        let held = source.replacing("/fixtures/Atlas/main/.next", with: "/fixtures/Atlas/preview-18/.next")
        let preview = try CleanupPreview(plan: SamplePlan(fixture: Data(held.utf8)))
        #expect(!preview.included.contains { $0.id == "checkout" })
        #expect(preview.held.contains { $0.id == "checkout" && $0.status == .held("Contains held caches") })
    }

    @Test func renamedDuplicateContainerStillHasTheSameEngineIdentity() throws {
        let source = try fixture()
        var json = try #require(JSONSerialization.jsonObject(with: Data(source.utf8)) as? [String: Any])
        var entries = try #require(json["entries"] as? [[String: Any]])
        var extra = try #require(entries.first { $0["sampleID"] as? String == "smoke" })
        extra["sampleID"] = "alias"
        let id = String(repeating: "a", count: 64)
        extra["target"] = "/another-name (\(id))"
        entries.append(extra)
        json["entries"] = entries
        let bytes = try JSONSerialization.data(withJSONObject: json)
        #expect(throws: ApprovalDiagnostic.Reason.invalidTarget) { try SamplePlan(fixture: bytes) }
    }

    private func fixture() throws -> String {
        let url = try #require(Bundle.main.url(forResource: "SamplePlan", withExtension: "json"))
        return try String(contentsOf: url, encoding: .utf8)
    }
}
