import Foundation
import Testing

@testable import StorageBar

extension RoutineReviewTests {
    @Test func engineWorkspaceIgnoresDailyReportActionsAndEvents() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(age: 120)])
        let routine = review(scanner)
        let workspace = ReviewWorkspace(sample: CleanupPreview(), routine: routine, sampleLaunch: false, isolated: true)
        await routine.loadSample()
        let button = try #require(routine.review)
        #expect(!workspace.allowsDailyReports)
        workspace.receiveReport(at: .now)
        #expect(!routine.isBusy)
        workspace.show(.reports)
        #expect(workspace.active === routine)
        #expect(routine.review?.id == button.id)
        #expect(await scanner.scans == 1)
        workspace.showSample(.ready)
        workspace.show(.reports)
        #expect(workspace.active === workspace.sample)
        workspace.show(.routine)
        #expect(workspace.active === routine)
    }

    @Test func onlyOrdinaryLaunchCanFallBackToDailyReports() {
        let isolated = ReviewWorkspace(sample: CleanupPreview(), routine: nil, sampleLaunch: false, isolated: true)
        isolated.show(.reports)
        #expect(!isolated.allowsDailyReports)
        #expect(isolated.active === isolated.sample)
        let ordinary = ReviewWorkspace(sample: CleanupPreview(), routine: nil, sampleLaunch: false)
        #expect(ordinary.allowsDailyReports)
        #expect(ordinary.source == .reports)
    }
}
