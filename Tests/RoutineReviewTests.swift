import Foundation
import Testing

@testable import StorageBar

@MainActor
struct RoutineReviewTests {
    actor Scanner: CacheScanner {
        private var observations: [SamplePlan]
        private(set) var scans = 0
        private(set) var paths: [String] = []
        private var afterFirst: (@Sendable () async -> Void)?

        init(_ observations: [SamplePlan]) { self.observations = observations }

        func scan() throws -> SamplePlan {
            scans += 1
            guard !observations.isEmpty else { throw CocoaError(.fileReadUnknown) }
            return observations.removeFirst()
        }

        func afterFirstItem(_ action: @escaping @Sendable () async -> Void) { afterFirst = action }

        func perform(_ approval: SampleApproval, index: Int) async -> CleanupOutcome.Status {
            paths.append(approval.targets[index].target)
            if index == 0 { await afterFirst?() }
            return .removed
        }
    }

    let base = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)

    func inventory(
        _ ready: Set<String> = ["build", "local"], age: TimeInterval = 1
    ) throws -> SamplePlan {
        let fixture = try #require(Bundle.main.url(forResource: "SamplePlan", withExtension: "json"))
        let raw = try JSONSerialization.jsonObject(with: Data(contentsOf: fixture))
        var json = try #require(raw as? [String: Any])
        var engine = try #require(json["dockerHistory"] as? [String: Any])
        var rows = Array(try #require(json["entries"] as? [[String: Any]]).prefix(4))
        if ready.contains("third") || ready.contains("replacement") {
            var extra = try #require(rows.first)
            var proof = try #require(extra["approval"] as? [String: String])
            proof["targetId"] = "1:8:1"
            extra["approval"] = proof
            extra["sampleID"] = ready.contains("third") ? "third" : "replacement"
            if ready.contains("third") { extra["target"] = "/fixtures/Atlas/menu-polish/demo/.next" }
            rows.append(extra)
        }
        let date = Date.now.addingTimeInterval(-age)
        let format = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
        json["observedAt"] = date.formatted(format)
        engine["observedAt"] = json["observedAt"]
        json["dockerHistory"] = engine
        json["entries"] = rows.compactMap { row -> [String: Any]? in
            guard let name = row["sampleID"] as? String else { return nil }
            var entry = row
            if name == "dependencies", !ready.contains(name) {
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

    func review(_ scanner: Scanner) -> CleanupPreview {
        CleanupPreview(routine: CacheRunner(base: base, scanner: scanner, routine: true))
    }

    @Test func dependenciesNeedTheirOwnExactSelection() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(["local", "dependencies"]), inventory(["local"])])
        let preview = review(scanner)
        await preview.loadSample()
        let cache = try #require(preview.ready.first { $0.name == ".next-local" })
        let dependencies = try #require(preview.ready.first { $0.name == "node_modules" })
        preview.toggle(dependencies)
        let cacheOnly = try #require(preview.review)
        #expect(cacheOnly.items == [cache])
        preview.toggle(cache)
        preview.toggle(dependencies)
        let approved = try #require(preview.review)
        #expect(approved.items == [dependencies])
        await preview.clean(reviewed: cacheOnly, delay: .zero)
        #expect(await scanner.paths.isEmpty)
        await preview.clean(reviewed: approved, delay: .zero)
        #expect(await scanner.paths == ["/fixtures/Atlas/preview-18/node_modules"])
        #expect(preview.selectedReceipt?.results.map(\.item) == [dependencies])
        #expect(preview.ready == [cache])
        await preview.clean(reviewed: approved, delay: .zero)
        #expect(await scanner.paths.count == 1)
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
        await scanner.afterFirstItem { [weak preview] in await preview?.cancel() }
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

extension RoutineReviewTests {
    func awaitScan(_ routine: CleanupPreview) async throws {
        let limit = ContinuousClock.now.advanced(by: .seconds(5))
        while routine.isBusy && ContinuousClock.now < limit {
            try await Task.sleep(for: .milliseconds(2))
        }
        try #require(!routine.isBusy)
    }

    @Test func newReportRetiresTheOldButtonAndOnlyWorkerResultsDriveTheDot() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(age: 120), inventory(["build"], age: 5)])
        let routine = review(scanner)
        let workspace = ReviewWorkspace(sample: CleanupPreview(), routine: routine, sampleLaunch: false)
        await routine.loadSample()
        routine.toggle(try #require(routine.ready.last))
        let button = try #require(routine.review)
        let report = Date.now.addingTimeInterval(-30)
        workspace.receiveReport(at: button.scannedAt)
        #expect(routine.review?.id == button.id)
        workspace.receiveReport(at: report)
        #expect(routine.isBusy)
        #expect(routine.review == nil)
        #expect(workspace.eligibleCount(reportCount: 9) == 0)
        try await awaitScan(routine)
        #expect(workspace.eligibleCount(reportCount: 9) == 1)
        #expect(routine.review?.id != button.id)
        #expect(routine.included == button.items)
        await routine.clean(reviewed: button, delay: .zero)
        workspace.receiveReport(at: report)
        #expect(!routine.isBusy)
        #expect(await scanner.scans == 2)
        #expect(await scanner.paths.isEmpty)
    }

    @Test(arguments: [true, false])
    func pendingReportsWaitForTheReceiptAndCoalesce(coveredByRescan: Bool) async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([
            inventory(["build"], age: 120),
            inventory([], age: coveredByRescan ? 5 : 60),
            inventory(["local"], age: 5)
        ])
        let routine = review(scanner)
        let workspace = ReviewWorkspace(sample: CleanupPreview(), routine: routine, sampleLaunch: false)
        await routine.loadSample()
        let button = try #require(routine.review)
        await scanner.afterFirstItem { [weak workspace] in
            await workspace?.receiveReport(at: .now.addingTimeInterval(-90))
            await workspace?.receiveReport(at: .now.addingTimeInterval(-30))
        }
        await routine.clean(reviewed: button, delay: .zero)
        try await awaitScan(routine)
        #expect(routine.selectedReceipt?.id == button.id)
        #expect(routine.selectedReceipt?.results.first?.status == .removed)
        #expect(await scanner.paths == [button.targets[0].target])
        #expect(await scanner.scans == (coveredByRescan ? 2 : 3))
        #expect(workspace.eligibleCount(reportCount: 10) == (coveredByRescan ? 0 : 1))
    }

    @Test func failureDoesNotLoopOrAdoptTheReportAndSampleModeNeverRefreshesTheWorker() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(age: 60)])
        let routine = review(scanner)
        let workspace = ReviewWorkspace(sample: CleanupPreview(), routine: routine, sampleLaunch: false)
        await routine.loadSample()
        let report = Date.now.addingTimeInterval(-30)
        workspace.receiveReport(at: report)
        try await awaitScan(routine)
        #expect(routine.sampleUnavailable)
        #expect(workspace.eligibleCount(reportCount: 9) == 0)
        workspace.receiveReport(at: report)
        workspace.receiveReport(at: report.addingTimeInterval(-1))
        #expect(!routine.isBusy)
        workspace.showSample(.ready)
        workspace.receiveReport(at: .now)
        #expect(!routine.isBusy)
        #expect(await scanner.scans == 2)
        #expect(await scanner.paths.isEmpty)
    }
}
