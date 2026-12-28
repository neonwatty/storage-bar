import Foundation
import SwiftUI

@main
struct StorageBarApp: App {
    private static let disposable = ProcessInfo.processInfo.arguments.contains("--disposable")
    private static let projects = ProcessInfo.processInfo.arguments.contains("--cache-projects")
    private static let workerProjects =
        ProcessInfo.processInfo.arguments.contains("--worker-projects")
        && WorkerPair.isRehearsal(Bundle.main.bundleIdentifier ?? "")
    private static let sampleLaunch =
        workerProjects || projects || disposable || ProcessInfo.processInfo.arguments.contains("--sample")

    private static func runner() -> (any CleanupRunner)? {
        if workerProjects {
            let worker = WorkerLink()
            return CacheRunner(scanner: ProjectScanner { try await worker.exchange($0) })
        }
        if projects { return CacheRunner(scanner: ProjectScanner()) }
        return disposable ? FixtureRunner() : nil
    }

    @State private var preview = CleanupPreview(fixtures: Self.runner())
    @State private var reports = LiveStorageReports()
    @State private var showsSample = Self.sampleLaunch

    var body: some Scene {
        MenuBarExtra {
            StorageMenu(showsSample: $showsSample, fixtureOnly: Self.sampleLaunch, reports: reports, preview: preview)
        } label: {
            Image(nsImage: indicator.image)
                .accessibilityLabel(indicator.accessibilityLabel)
        }
        .menuBarExtraStyle(.menu)

        Window("Review Cleanup", id: "cleanup") {
            reviewWindow
                .task { startMonitoring() }
        }
        .defaultSize(width: 520, height: 470)
        .defaultLaunchBehavior(.presented)
    }

    private var indicator: MenuBarIndicator {
        let liveCount = reports.canShowOpportunity ? reports.report?.ready.count ?? 0 : 0
        return MenuBarIndicator(eligibleCount: showsSample ? preview.ready.count : liveCount)
    }

    @ViewBuilder
    private var reviewWindow: some View {
        if showsSample {
            CleanupReview(preview: preview, showDailyReport: dailyReportAction)
        } else {
            ReportReview(reports: reports, showSample: openSample)
        }
    }

    private var dailyReportAction: (() -> Void)? {
        if Self.sampleLaunch { return nil }
        return { openReport() }
    }

    private func startMonitoring() {
        if !Self.sampleLaunch { reports.startMonitoring() }
    }

    private func openReport() {
        preview.leaveSample()
        showsSample = false
    }

    private func openSample() {
        preview.show(.review)
        showsSample = true
    }
}
