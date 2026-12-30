import Foundation
import Testing

@testable import StorageBar

extension RoutineReviewTests {
    @Test func menuReflectsOnlyTheCurrentIsolatedSource() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let routine = review(try Scanner([inventory()]))
        let sample = CleanupPreview()
        let workspace = ReviewWorkspace(sample: sample, routine: routine, sampleLaunch: false, isolated: true)
        func indicator() -> MenuBarIndicator {
            MenuBarIndicator(eligibleCount: workspace.eligibleCount(reportCount: 42))
        }

        #expect(!indicator().showsBadge)
        await routine.loadSample()
        #expect(indicator().eligibleCount == 2)
        routine.expireIfNeeded(at: .distantFuture)
        #expect(!indicator().showsBadge)
        workspace.showSample(.ready)
        await sample.loadSample()
        #expect(sample.runner == nil)
        #expect(indicator().eligibleCount == 4)
        for scenario in [PreviewScenario.empty, .stale, .offline] {
            workspace.showSample(scenario)
            #expect(!indicator().showsBadge)
        }
        await sample.scan(delay: .zero)
        #expect(!indicator().showsBadge)
        await sample.scan(reconnect: true, delay: .zero)
        #expect(indicator().eligibleCount == 4)
        workspace.show(.routine)
        #expect(!indicator().showsBadge)
    }

    @Test func busyScanHidesTheDotAndIgnoresRepeatOrSourceSwitch() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(), inventory(["local"])])
        let routine = review(scanner)
        let workspace = ReviewWorkspace(sample: CleanupPreview(), routine: routine, sampleLaunch: false, isolated: true)
        await routine.loadSample()
        let task = Task { await routine.scan() }
        defer { task.cancel() }
        let limit = ContinuousClock.now.advanced(by: .seconds(2))
        while !routine.isBusy && ContinuousClock.now < limit { await Task.yield() }
        try #require(routine.isBusy)
        #expect(workspace.eligibleCount(reportCount: 42) == 0)
        workspace.showSample(.empty)
        #expect(workspace.active === routine)
        await routine.scan(delay: .zero)
        await task.value
        #expect(workspace.eligibleCount(reportCount: 42) == 1)
        #expect(await scanner.scans == 2)
    }
}
