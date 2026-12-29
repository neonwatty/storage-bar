import SwiftUI

struct ReportReviewContent: View {
    let report: DailyStorageReport
    let reports: any ReportPresentation
    let viewCandidates: () -> Void
    let viewHeld: () -> Void
    let viewIssues: () -> Void

    var body: some View {
        Form {
            Section {
                ReviewSpaceRow(
                    available: report.disk?.freeBytes.formatted(.byteCount(style: .file)),
                    scannedAt: report.observedAt)
            }
            if reports.manualScanMessage != nil || reports.warning != nil {
                Section {
                    if let status = reports.manualScanMessage {
                        Text(status)
                    }
                    if let warning = reports.warning {
                        Text(warning)
                    }
                    if reports.showingPreviousReport {
                        Text("Showing the last complete report.")
                            .foregroundStyle(.secondary)
                    }
                    if !reports.scanIssues.isEmpty {
                        Button("View Scan Issues…", action: viewIssues)
                    }
                }
            }
            Section {
                VStack(alignment: .leading, spacing: 7) {
                    Text(headline)
                        .font(.title2.weight(.semibold))
                    if !report.scope.isEmpty {
                        Text(report.scope).foregroundStyle(.secondary)
                        Text(report.estimate).foregroundStyle(.secondary)
                        Button("View Candidates…", action: viewCandidates)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 4)
            }
            if !report.held.isEmpty {
                Section {
                    ReviewHeldRow(count: report.held.count, showItems: viewHeld)
                }
            }
        }
        .formStyle(.grouped)
    }

    private var headline: String {
        let count = report.ready.count
        if reports.warning != nil {
            return count == 1 ? "1 candidate in last report" : "\(count) candidates in last report"
        }
        switch count {
        case 0: return "Nothing to clean"
        case 1: return "1 item ready for review"
        default: return "\(count) items ready for review"
        }
    }
}
