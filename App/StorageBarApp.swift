import Foundation
import SwiftUI

@main
enum StorageBarMain {
    @MainActor
    static func main() async {
        #if STORAGEBAR_ENGINE_TEST
            await EngineRehearsal.start()
        #elseif STORAGEBAR_LOCAL_QA
            guard WorkerPair.testingPolicy,
                Bundle.main.object(forInfoDictionaryKey: "StorageBarLocalQA") as? Bool == true
            else { exit(EXIT_FAILURE) }
            StorageBarApp.main()
        #else
            StorageBarApp.main()
        #endif
    }
}

struct StorageBarApp: App {
    #if STORAGEBAR_ENGINE_TEST || STORAGEBAR_LOCAL_QA
        // This variant must use its signed worker even if launched with a
        // command line intended for the ordinary synthetic fixture runners.
        @State private var workspace = ReviewWorkspace.configured(
            sample: CleanupPreview(), sampleLaunch: false)
    #else
        private static let disposable = ProcessInfo.processInfo.arguments.contains("--disposable")
        private static let projects = ProcessInfo.processInfo.arguments.contains("--cache-projects")
        private static let workerProjects =
            ProcessInfo.processInfo.arguments.contains("--worker-projects")
            && WorkerPair.isRehearsal(Bundle.main.bundleIdentifier ?? "")
        private static let sampleLaunch =
            projects || disposable || ProcessInfo.processInfo.arguments.contains("--worker-projects")
            || ProcessInfo.processInfo.arguments.contains("--sample")

        private static func runner() -> (any CleanupRunner)? {
            if workerProjects {
                let worker = WorkerLink()
                return CacheRunner(scanner: ProjectScanner { try await worker.exchange($0) })
            }
            if projects { return CacheRunner(scanner: ProjectScanner()) }
            return disposable ? FixtureRunner() : nil
        }

        @State private var workspace = ReviewWorkspace.configured(
            sample: CleanupPreview(fixtures: Self.runner()), sampleLaunch: Self.sampleLaunch)
    #endif
    @State private var reports = LiveStorageReports()
    #if STORAGEBAR_LOCAL_QA
        @AppStorage("qaAppearance") private var appearance = QAAppearance.system
    #endif

    var body: some Scene {
        MenuBarExtra {
            StorageMenu(workspace: workspace, reports: reports)
        } label: {
            Image(nsImage: indicator.image)
                .accessibilityLabel(indicator.accessibilityLabel)
        }
        .menuBarExtraStyle(.menu)

        Window("Review Cleanup", id: "cleanup") {
            #if STORAGEBAR_LOCAL_QA
                LocalQAReview(workspace: workspace, reports: reports)
            #else
                reviewWindow
                    .task { startMonitoring() }
            #endif
        }
        #if STORAGEBAR_LOCAL_QA
            .defaultSize(width: 680, height: 690)
        #else
            .defaultSize(width: 520, height: 470)
        #endif
        .defaultLaunchBehavior(.presented)
        #if STORAGEBAR_LOCAL_QA
            Window("Scan Scope", id: "scope") {
                ScopeView(
                    store: ScopeStore(
                        home: URL.applicationSupportDirectory.appending(component: "ScopePractice"),
                        practice: true)
                )
                .preferredColorScheme(appearance.scheme)
            }
            .defaultSize(width: 630, height: 660)
            .defaultLaunchBehavior(.suppressed)
        #endif
    }

    private var indicator: MenuBarIndicator {
        let liveCount = reports.canShowOpportunity ? reports.report?.ready.count ?? 0 : 0
        return MenuBarIndicator(eligibleCount: workspace.eligibleCount(reportCount: liveCount))
    }

    @ViewBuilder
    private var reviewWindow: some View {
        if let active = workspace.active {
            CleanupReview(preview: active, showDailyReport: dailyReportAction)
                .id(workspace.source)
        } else {
            ReportReview(reports: reports, showSample: openSample, showRoutine: routineAction)
        }
    }

    private var dailyReportAction: (() -> Void)? {
        guard workspace.allowsDailyReports else { return nil }
        return { workspace.show(.reports) }
    }

    private var routineAction: (() -> Void)? {
        guard workspace.routine != nil else { return nil }
        return { workspace.show(.routine) }
    }

    private func startMonitoring() {
        guard workspace.allowsDailyReports else { return }
        reports.startMonitoring { [weak workspace] date in
            workspace?.receiveReport(at: date)
        }
    }

    private func openSample() { workspace.show(.sample) }
}
