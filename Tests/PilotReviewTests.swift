import Foundation
import Testing

@testable import StorageBar

@MainActor
struct PilotReviewTests {
    private actor Scanner: CacheScanner {
        let plan: SamplePlan
        private(set) var scans = 0
        private(set) var dispatched: [String] = []
        private var offline = false

        init(_ plan: SamplePlan) { self.plan = plan }

        func disconnect() { offline = true }

        func scan() throws -> SamplePlan {
            scans += 1
            if offline { throw CocoaError(.fileReadUnknown) }
            return plan
        }

        func perform(_ approval: SampleApproval, index: Int) -> CleanupOutcome.Status {
            dispatched.append(approval.targets[index].target)
            return .removed
        }
    }

    private let base = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)

    private enum Inventory {
        case ready, firstHeld, firstGone, unsafePaths
    }

    private func makePlan(_ inventory: Inventory = .ready, confirming approval: UUID? = nil) throws -> SamplePlan {
        let source = try #require(Bundle.main.url(forResource: "SamplePlan", withExtension: "json"))
        let raw = try JSONSerialization.jsonObject(with: Data(contentsOf: source))
        var json = try #require(raw as? [String: Any])
        var engine = try #require(json["dockerHistory"] as? [String: Any])
        let now = Date.now.addingTimeInterval(-1)
        let format = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
        engine["observedAt"] = now.formatted(format)
        json["dockerHistory"] = engine
        json["observedAt"] = now.formatted(format)
        json["confirmedPilotID"] = approval?.uuidString.lowercased()
        var rows = try #require(json["entries"] as? [[String: Any]])
        switch inventory {
        case .ready: break
        case .firstHeld: rows[0]["decision"] = "held"
        case .firstGone: rows.removeFirst()
        case .unsafePaths:
            rows[0]["target"] = "/fixtures/Atlas/menu-polish/hidden\nfolder/.next"
            rows[1]["target"] = "/fixtures/Atlas/preview-18/hidden\u{202E}folder/.next-local"
        }
        json["entries"] = rows.prefix(3).map { row in
            var entry = row
            entry["lastActivityAt"] = now.addingTimeInterval(-20 * 86_400).formatted(format)
            return entry
        }
        return try SamplePlan(cacheReport: JSONSerialization.data(withJSONObject: json), now: .now)
    }

    private func open(_ scanner: Scanner) async -> PilotReviewModel {
        let model = PilotReviewModel(runner: CacheRunner(base: base, scanner: scanner, singleUse: true))
        await model.scan()
        return model
    }

    @Test func onlyOneChosenCacheIsDispatchedAndRescanned() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let plan = try makePlan()
        let scanner = Scanner(plan)
        let model = await open(scanner)
        #expect(model.selection == nil)
        #expect(model.choices.map(\.item.name) == [".next", ".next-local"])
        model.choose(try #require(plan.candidates.last))
        #expect(model.selection == nil)
        let target = try #require(model.choices.last)
        model.choose(target)
        let approved = try #require(model.selection)
        #expect(approved.targets == [target])
        #expect(await scanner.dispatched.isEmpty)
        await model.remove(approved)
        #expect(model.receipt?.record.results.map(\.status) == [.removed])
        #expect(model.receipt?.path == target.target)
        #expect(model.receipt?.status != .removed)
        #expect(model.choices.isEmpty)
        #expect(await scanner.scans == 2)
        await model.remove(approved)
        let next = await open(scanner)
        #expect(next.receipt?.record.id == approved.id)
        #expect(next.choices.isEmpty)
        next.choose(target)
        #expect(next.selection == nil)
        await next.remove(approved)
        #expect(await scanner.dispatched == [target.target])
        await scanner.disconnect()
        let offline = await open(scanner)
        #expect(offline.phase == .unavailable)
        #expect(offline.receipt?.record.id == approved.id)
        #expect(offline.choices.isEmpty)
    }

    @Test func onlyAMatchingConfirmationWithNoRemainingTargetConfirmsRemoval() throws {
        let approval = UUID()
        let plan = try makePlan(confirming: approval)
        let target = try #require(plan.candidates.first)
        let outcome = CleanupOutcome(item: target.item, status: .removed)
        let earlier = plan.report.observedAt.addingTimeInterval(-60)
        let record = SampleReceiptRecord(
            id: approval, date: earlier, results: [outcome], space: .observed(nil, nil))
        #expect(PilotReceipt(record).status != .removed)
        #expect(PilotReceipt(record, report: plan.report).status != .removed)
        let held = try makePlan(.firstHeld, confirming: approval)
        #expect(PilotReceipt(record, report: held.report).status != .removed)
        let changed = try makePlan(.firstGone, confirming: approval)
        #expect(PilotReceipt(record, report: changed.report).status == .removed)
        let later = SampleReceiptRecord(
            id: record.id, date: earlier, results: [outcome], space: .observed(nil, FixtureSpace(date: .now, bytes: 0)))
        #expect(PilotReceipt(later, report: changed.report).status != .removed)
    }

    @Test func unrelatedOmissionAndAnotherApprovalCannotConfirmASavedResult() throws {
        let plan = try makePlan()
        let target = try #require(plan.candidates.first)
        let record = SampleReceiptRecord(
            id: UUID(), date: plan.report.observedAt.addingTimeInterval(-60),
            results: [CleanupOutcome(item: target.item, status: .removed)], space: .observed(nil, nil))
        let unrelated = try makePlan(.firstGone)
        #expect(unrelated.report.confirmedPilotID == nil)
        let current = PilotReceipt(record, report: unrelated.report)
        #expect(!current.isHistorical)
        #expect(current.status != .removed)
        let saved = PilotReceipt(record, report: unrelated.report, fromHistory: true)
        #expect(saved.isHistorical)
        #expect(saved.status != .removed)
        let other = try makePlan(.firstGone, confirming: UUID())
        let mismatch = PilotReceipt(record, report: other.report, fromHistory: true)
        #expect(!mismatch.isHistorical)
        #expect(mismatch.status != .removed)
    }

    @Test func changedSelectionAndExpiredReviewCannotRemove() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner(makePlan())
        let model = await open(scanner)
        model.choose(try #require(model.choices.first))
        let previous = try #require(model.selection)
        model.back()
        #expect(model.selection == nil)
        model.choose(try #require(model.choices.last))
        await model.remove(previous)
        #expect(model.phase == .expired)
        await model.scan()
        model.choose(try #require(model.choices.first))
        let expired = try #require(model.selection)
        await model.remove(expired, at: expired.scannedAt.addingTimeInterval(86_401))
        #expect(model.phase == .expired)
        #expect(model.selection == nil)
        #expect(model.receipt == nil)
        #expect(await scanner.dispatched.isEmpty)
    }

    @Test func unsafePathsAreNeverPresentedOrSelectable() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let plan = try makePlan(.unsafePaths)
        let model = await open(Scanner(plan))
        #expect(model.phase == .ready)
        #expect(model.choices.isEmpty)
        for target in plan.candidates { model.choose(target) }
        #expect(model.selection == nil)
    }
}
