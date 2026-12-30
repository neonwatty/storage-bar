import Foundation
import Observation

/// Sample scenarios and report rows can never supply a routine approval.
@MainActor
@Observable
final class ReviewWorkspace {
    enum Source { case reports, sample, routine }

    let sample: CleanupPreview
    let routine: CleanupPreview?
    private let sampleLaunch: Bool
    let allowsDailyReports: Bool
    private(set) var source: Source

    init(sample: CleanupPreview, routine: CleanupPreview?, sampleLaunch: Bool, isolated: Bool = false) {
        self.sample = sample
        self.sampleLaunch = sampleLaunch
        self.routine = sampleLaunch ? nil : routine
        allowsDailyReports = !sampleLaunch && !isolated && routine?.policy == nil
        if !sampleLaunch && routine != nil {
            source = .routine
        } else {
            source = allowsDailyReports ? .reports : .sample
        }
    }

    static func configured(sample: CleanupPreview, sampleLaunch: Bool) -> ReviewWorkspace {
        var routine: CleanupPreview?
        if !sampleLaunch && WorkerPair.routineAvailable {
            let worker = WorkerLink()
            let runner = CacheRunner(
                base: URL.applicationSupportDirectory.appending(path: "StorageBar/CacheBatches"),
                scanner: ProjectScanner.paired(worker), routine: true,
                worktrees: WorkerPair.testingWorktrees, containers: WorkerPair.testingContainers,
                images: ReviewClock.imageClock != nil, requests: WorkerPair.testingRoutine)
            routine = CleanupPreview(routine: runner, policyEnabled: WorkerPair.testingPolicy)
        }
        #if STORAGEBAR_ENGINE_TEST || STORAGEBAR_LOCAL_QA
            return ReviewWorkspace(sample: sample, routine: routine, sampleLaunch: sampleLaunch, isolated: true)
        #else
            return ReviewWorkspace(sample: sample, routine: routine, sampleLaunch: sampleLaunch)
        #endif
    }

    var active: CleanupPreview? {
        switch source {
        case .reports: nil
        case .sample: sample
        case .routine: routine
        }
    }

    func eligibleCount(reportCount: Int) -> Int {
        guard let active else { return reportCount }
        return active.isBusy ? 0 : active.ready.count
    }

    func receiveReport(at date: Date) {
        guard allowsDailyReports, source == .routine else { return }
        routine?.refreshForReport(at: date)
    }

    func show(_ next: Source) {
        guard !sampleLaunch, next != source, active?.isBusy != true else { return }
        guard next != .reports || allowsDailyReports else { return }
        guard next != .routine || routine != nil else { return }
        active?.leaveSample()
        source = next
        active?.show(.review)
    }

    func showSample(_ scenario: PreviewScenario) {
        show(.sample)
        if source == .sample { sample.select(scenario) }
    }
}
