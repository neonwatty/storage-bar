import SwiftUI

@main
struct StorageBarApp: App {
    @State private var preview = CleanupPreview()
    @State private var reports = LiveStorageReports()
    @State private var showsSample = false

    var body: some Scene {
        let count = reports.canShowOpportunity ? reports.report?.ready.count ?? 0 : 0
        let indicator = MenuBarIndicator(eligibleCount: count)

        MenuBarExtra {
            StorageMenu(showsSample: $showsSample, reports: reports, preview: preview)
        } label: {
            Image(systemName: MenuBarIndicator.symbol)
                .overlay(alignment: .topTrailing) {
                    if indicator.showsBadge {
                        Circle()
                            .fill(PrototypePalette.apricot)
                            .frame(width: 5, height: 5)
                            .accessibilityHidden(true)
                    }
                }
                .accessibilityLabel(indicator.accessibilityLabel)
        }
        .menuBarExtraStyle(.menu)

        Window("Review Cleanup", id: "cleanup") {
            Group {
                if showsSample {
                    CleanupReview(preview: preview, showDailyReport: openReport)
                } else {
                    ReportReview(reports: reports, showSample: openSample)
                }
            }
            .task { reports.startMonitoring() }
        }
        .defaultSize(width: 490, height: 420)
        .defaultLaunchBehavior(.presented)
    }

    private func openReport() { showsSample = false }

    private func openSample() {
        preview.select(.ready)
        showsSample = true
    }
}
