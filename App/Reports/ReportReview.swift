import SwiftUI
import UniformTypeIdentifiers

struct ReportReview: View {
    private enum Detail: Hashable, Identifiable {
        case candidates
        case held
        case issues

        var id: Self { self }
    }

    @State private var choosesFolder = false
    @State private var detail: Detail?

    let reports: LiveStorageReports
    let showSample: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            if let report = reports.report {
                reportContent(report)
            } else if reports.isReading || reports.isScanning {
                ProgressView(reports.isScanning ? "Scanning…" : "Reading daily report…")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ContentUnavailableView(
                    reports.hasFolder ? "Daily Report Unavailable" : "Connect Daily Reports",
                    systemImage: "internaldrive",
                    description: Text(
                        reports.warning ?? "Choose the folder where your daily storage reports are saved."))
            }
            Divider()
            footer
        }
        .frame(minWidth: 465, minHeight: 345)
        .tint(PrototypePalette.plum)
        .fileImporter(isPresented: $choosesFolder, allowedContentTypes: [.folder], onCompletion: connect)
        .sheet(item: $detail) { detail in
            if detail == .issues {
                ScanIssuesView(issues: reports.scanIssues)
            } else if let report = reports.report {
                ReportItemList(
                    title: detail == .held ? "Held Items" : "Report Candidates",
                    entries: detail == .held ? report.held : report.ready)
            }
        }
    }

    private func reportContent(_ report: DailyStorageReport) -> some View {
        Form {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    Text(headline(report))
                        .font(.title2.weight(.semibold))
                        .accessibilityAddTraits(.isHeader)
                    if !report.scope.isEmpty {
                        Text(report.scope).foregroundStyle(.secondary)
                        Text(report.estimate).foregroundStyle(.secondary)
                        Button("View Candidates…") { detail = .candidates }
                    }
                    if let status = reports.manualScanMessage {
                        Text(status).foregroundStyle(.secondary)
                    }
                    if let warning = reports.warning {
                        Text(warning).foregroundStyle(.secondary)
                    }
                    if reports.showingPreviousReport {
                        Text("Showing the last complete report.").foregroundStyle(.secondary)
                    }
                    if !reports.scanIssues.isEmpty {
                        Button("View Scan Issues…") { detail = .issues }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 5)
            }
            if !report.held.isEmpty {
                Section {
                    LabeledContent("Held", value: "\(report.held.count) items")
                    Button("View Held Items…") { detail = .held }
                }
            }
        }
        .formStyle(.grouped)
    }

    private var footer: some View {
        HStack {
            if let date = reports.report?.observedAt {
                Text("Scanned \(date.formatted(date: .abbreviated, time: .shortened))")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            } else if !reports.hasFolder {
                Button("Try Sample", action: showSample)
            }
            Spacer()
            if reports.hasFolder {
                Button("Reload", action: reload)
                    .disabled(reports.isReading)
            }
            Button(reports.hasFolder ? "Change Folder…" : "Choose Report Folder…", action: chooseFolder)
                .disabled(reports.isScanning)
            if reports.supportsManualScan {
                Button("Scan Now", action: scanNow)
                    .buttonStyle(.borderedProminent)
                    .disabled(reports.isScanning)
            }
        }
        .padding(16)
    }

    private func headline(_ report: DailyStorageReport) -> String {
        let count = report.ready.count
        if reports.warning != nil { return "\(count) candidates in last report" }
        switch count {
        case 0: return "Nothing ready to clean"
        case 1: return "1 item ready to clean"
        default: return "\(count) items ready to clean"
        }
    }

    private func connect(_ selection: Result<URL, any Error>) {
        guard case .success(let folder) = selection else { return }
        Task { await reports.connect(folder) }
    }

    private func chooseFolder() { choosesFolder = true }

    private func scanNow() { Task { await reports.scanNow() } }

    private func reload() { Task { await reports.reload() } }
}
