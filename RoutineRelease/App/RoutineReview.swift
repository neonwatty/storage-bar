import SwiftUI

struct RoutineReview: View {
    let reports: RoutineReports

    var body: some View {
        VStack(spacing: 0) {
            Label("Private inventory · Read-only", systemImage: "internaldrive")
                .font(.headline)
                .padding(16)
            Divider()
            Group {
                if let report = reports.report {
                    // Only complete, empty reports can pass RoutineScan.
                    ReportReviewContent(
                        report: report, reports: reports, viewCandidates: {}, viewHeld: {}, viewIssues: {})
                } else if let warning = reports.warning {
                    ContentUnavailableView(warning, systemImage: "internaldrive")
                } else {
                    ProgressView("Scanning…")
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            Divider()
            HStack {
                Text("Only the empty inventory is checked. Cleanup is disabled.")
                    .foregroundStyle(.secondary)
                Spacer()
                Button("Scan Now", action: reports.scanNow)
                    .buttonStyle(.borderedProminent)
                    .disabled(reports.isScanning)
            }
            .padding(16)
        }
        .frame(minWidth: 490, minHeight: 430)
        .tint(PrototypePalette.plum)
    }
}
