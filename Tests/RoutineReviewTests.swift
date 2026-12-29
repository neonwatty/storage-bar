import Foundation
import Testing

@testable import StorageBar

@MainActor
struct RoutineReviewTests {
    private actor Scanner: CacheScanner {
        private var observations: [SamplePlan]
        private(set) var paths: [String] = []
        private var cancel: (@Sendable () async -> Void)?

        init(_ observations: [SamplePlan]) { self.observations = observations }

        func scan() throws -> SamplePlan {
            guard !observations.isEmpty else { throw CocoaError(.fileReadUnknown) }
            return observations.removeFirst()
        }

        func cancelAfterFirst(_ action: @escaping @Sendable () async -> Void) { cancel = action }

        func perform(_ approval: SampleApproval, index: Int) async -> CleanupOutcome.Status {
            paths.append(approval.targets[index].target)
            if index == 0 { await cancel?() }
            return .removed
        }
    }

    private let base = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)

    private func inventory(
        _ ready: Set<String> = ["build", "local"], age: TimeInterval = 1
    ) throws -> SamplePlan {
        let fixture = try #require(Bundle.main.url(forResource: "SamplePlan", withExtension: "json"))
        let raw = try JSONSerialization.jsonObject(with: Data(contentsOf: fixture))
        var json = try #require(raw as? [String: Any])
        var engine = try #require(json["dockerHistory"] as? [String: Any])
        let rows = try #require(json["entries"] as? [[String: Any]])
        let date = Date.now.addingTimeInterval(-age)
        let format = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
        json["observedAt"] = date.formatted(format)
        engine["observedAt"] = json["observedAt"]
        json["dockerHistory"] = engine
        json["entries"] = rows.prefix(4).compactMap { row -> [String: Any]? in
            guard let name = row["sampleID"] as? String else { return nil }
            var entry = row
            if name == "dependencies" {
                entry["decision"] = "hold"
                entry["reasons"] = ["Build running"]
                entry.removeValue(forKey: "approval")
            } else if name != "checkout", !ready.contains(name) {
                return nil
            }
            entry["lastActivityAt"] = date.addingTimeInterval(-20 * 86_400).formatted(format)
            return entry
        }
        return try SamplePlan(
            cacheReport: JSONSerialization.data(withJSONObject: json), now: date.addingTimeInterval(1))
    }

    private func review(_ scanner: Scanner) -> CleanupPreview {
        CleanupPreview(routine: CacheRunner(base: base, scanner: scanner, routine: true))
    }

    @Test func twoApprovalsPreserveBothReceiptsAfterRelaunch() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(), inventory(["local"]), inventory([]), inventory([])])
        let preview = review(scanner)
        await preview.loadSample()
        #expect(preview.ready.map(\.name) == [".next", ".next-local"])
        #expect(preview.readOnlyItems.map(\.kind) == [.worktree])
        #expect(preview.held.map(\.status) == [.held("Build running")])
        let all = try #require(preview.review)
        preview.toggle(try #require(preview.ready.last))
        let first = try #require(preview.review)
        #expect(first.items.map(\.name) == [".next"])
        await preview.clean(reviewed: all, delay: .zero)
        #expect(await scanner.paths.isEmpty)
        await preview.clean(reviewed: first, delay: .zero)
        let receipt = try #require(preview.selectedReceipt)
        #expect(receipt.id == first.id)
        #expect(preview.latestScanWarning(for: receipt) == nil)
        #expect(preview.ready.map(\.name) == [".next-local"])
        preview.show(.review)
        let second = try #require(preview.review)
        #expect(first.id != second.id)
        await preview.clean(reviewed: second, delay: .zero)
        #expect(preview.ready.isEmpty)
        #expect(preview.canReview)
        #expect(!preview.sampleUnavailable)
        let relaunched = review(scanner)
        await relaunched.loadSample()
        #expect(relaunched.history.map(\.id) == [second.id, first.id])
        #expect(relaunched.history.flatMap(\.results).map(\.status) == [.removed, .removed])
        await relaunched.clean(reviewed: first, delay: .zero)
        #expect(await scanner.paths == all.targets.map(\.target))
    }

    @Test func lostWorkerKeepsHistoryButCannotShowReadyOrAuthorizeAnotherBatch() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(["build"])])
        let preview = review(scanner)
        await preview.loadSample()
        let approved = try #require(preview.review)
        await preview.clean(reviewed: approved, delay: .zero)
        let receipt = try #require(preview.selectedReceipt)
        #expect(receipt.id == approved.id)
        #expect(preview.latestScanWarning(for: receipt) == "Latest scan unavailable")
        #expect(preview.sampleUnavailable)
        #expect(!preview.canReview)
        #expect(preview.ready.isEmpty)
        #expect(preview.review == nil)
        let unavailable = review(scanner)
        await unavailable.loadSample()
        #expect(unavailable.sampleUnavailable)
        #expect(unavailable.history.map(\.id) == [approved.id])
        await unavailable.clean(reviewed: approved, delay: .zero)
        #expect(await scanner.paths.count == 1)
    }

    @Test func aRecreatedFolderIsVisibleWithoutRewritingTheReceipt() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(["build"]), inventory(["build"])])
        let preview = review(scanner)
        await preview.loadSample()
        await preview.clean(delay: .zero)
        #expect(await scanner.paths.isEmpty)
        let batch = try #require(preview.review)
        await preview.clean(reviewed: batch, delay: .zero)
        let receipt = try #require(preview.selectedReceipt)
        #expect(receipt.results.first?.status == .removed)
        #expect(receipt.results.first?.cachePath == batch.targets.first?.target)
        #expect(preview.latestScanWarning(for: receipt) != nil)
        #expect(preview.ready.map(\.name) == [".next"])
        await preview.clean(reviewed: batch, delay: .zero)
        #expect(await scanner.paths.count == 1)
    }

    @Test func cancellationByTheViewStopsBeforeTheNextTarget() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(), inventory(["local"])])
        let preview = review(scanner)
        await preview.loadSample()
        let batch = try #require(preview.review)
        await scanner.cancelAfterFirst { [weak preview] in await preview?.cancel() }
        await preview.clean(reviewed: batch, delay: .zero)
        #expect(await scanner.paths == [batch.targets[0].target])
        #expect(preview.selectedReceipt?.results.map(\.status) == [.removed, .notRun("Cancelled")])
        #expect(preview.included.map(\.name) == [".next-local"])
    }

    @Test func sourceSwitchAndExpiryRetireAnOldButton() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(), inventory(), inventory(age: 86_401)])
        let routine = review(scanner)
        let workspace = ReviewWorkspace(sample: CleanupPreview(), routine: routine, sampleLaunch: false)
        #expect(workspace.active === routine)
        await routine.loadSample()
        #expect(workspace.eligibleCount(reportCount: 5) == 2)
        let old = try #require(routine.review)
        workspace.showSample(.ready)
        #expect(workspace.active === workspace.sample)
        #expect(routine.review == nil)
        await workspace.sample.loadSample()
        await workspace.sample.clean(delay: .zero)
        workspace.show(.reports)
        #expect(workspace.active == nil)
        #expect(workspace.eligibleCount(reportCount: 5) == 5)
        workspace.show(.routine)
        await routine.loadSample()
        await routine.clean(reviewed: old, delay: .zero)
        let current = try #require(routine.review)
        routine.expireIfNeeded(at: current.scannedAt.addingTimeInterval(86_401))
        #expect(routine.ready.isEmpty)
        #expect(workspace.eligibleCount(reportCount: 5) == 0)
        await routine.clean(reviewed: current, delay: .zero)
        await routine.scan(delay: .zero)
        #expect(routine.sampleUnavailable)
        #expect(routine.history.isEmpty)
        #expect(await scanner.paths.isEmpty)
    }

    @Test func sampleLaunchCannotSwitchToAnInstalledWorker() throws {
        #expect(!WorkerPair.routineAvailable)
        #expect(!WorkerPair.testingRoutine)
        let sample = CleanupPreview()
        let workspace = ReviewWorkspace(sample: sample, routine: review(Scanner([])), sampleLaunch: true)
        workspace.show(.routine)
        #expect(workspace.routine == nil)
        #expect(workspace.active === sample)
        let ordinary = ReviewWorkspace(sample: sample, routine: nil, sampleLaunch: false)
        ordinary.show(.routine)
        #expect(ordinary.source == .reports)
    }
}
