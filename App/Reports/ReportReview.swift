import SwiftUI
import UniformTypeIdentifiers

struct ReportReview: View {
    private enum Detail: Identifiable {
        case candidates
        case held
        case issues
        case pilot

        var id: Self { self }
    }

    @State private var choosesFolder = false
    @State private var detail: Detail?

    let reports: LiveStorageReports
    let showSample: () -> Void
    var showRoutine: (() -> Void)?

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Label("Daily Reports", systemImage: "internaldrive")
                    .font(.headline)
                Spacer()
                if let showRoutine {
                    Button("Review Cleanup…", action: showRoutine)
                        .disabled(reports.isScanning)
                } else if WorkerPair.pilotAvailable {
                    Button("Review Cache…") { detail = .pilot }
                        .disabled(reports.isScanning)
                }
                ScanScopeButton()
                Button("Try Sample", action: showSample)
            }
            .padding(16)
            Divider()
            content.frame(maxWidth: .infinity, maxHeight: .infinity)
            Divider()
            footer
        }
        .frame(minWidth: 490, minHeight: 430)
        .tint(PrototypePalette.plum)
        .fileImporter(isPresented: $choosesFolder, allowedContentTypes: [.folder], onCompletion: connect)
        .sheet(item: $detail) { detail in
            if detail == .pilot {
                PilotReview()
            } else if detail == .issues {
                ScanIssuesView(issues: reports.scanIssues)
            } else if let report = reports.report {
                ReportItemList(
                    title: detail == .held ? "Held Items" : "Report Candidates",
                    entries: detail == .held ? report.held : report.ready)
            }
        }
    }

    @ViewBuilder
    private var content: some View {
        if let report = reports.report, report.complete {
            ReportReviewContent(
                report: report, reports: reports, viewCandidates: { detail = .candidates },
                viewHeld: { detail = .held }, viewIssues: { detail = .issues })
        } else if reports.isReading || reports.isScanning {
            ProgressView(reports.isScanning ? "Scanning…" : "Reading daily report…")
        } else {
            ContentUnavailableView {
                Label(unavailableTitle, systemImage: "internaldrive")
            } description: {
                Text(unavailableDescription)
            } actions: {
                if !reports.scanIssues.isEmpty {
                    Button("View Scan Issues…") { detail = .issues }
                }
            }
        }
    }

    private var unavailableTitle: String {
        if !reports.hasFolder { return "Connect Daily Reports" }
        return reports.report == nil ? "Daily Report Unavailable" : "Scan incomplete"
    }

    private var unavailableDescription: String {
        if let message = reports.manualScanMessage ?? reports.failure { return message }
        if !reports.hasFolder { return "Choose the folder where your daily reports are saved." }
        return "Scan again to get a complete report."
    }

    private var footer: some View {
        HStack {
            Button(reports.hasFolder ? "Change Folder…" : "Choose Report Folder…", action: chooseFolder)
                .disabled(reports.isScanning)
            Spacer()
            if reports.hasFolder {
                Button("Reload", action: reload)
                    .disabled(reports.isReading)
            }
            if reports.supportsManualScan {
                Button("Scan Now", action: scanNow)
                    .buttonStyle(.borderedProminent)
                    .disabled(reports.isScanning)
            }
        }
        .padding(16)
    }

    private func connect(_ selection: Result<URL, any Error>) {
        guard case .success(let folder) = selection else { return }
        Task { await reports.connect(folder) }
    }

    private func chooseFolder() { choosesFolder = true }

    private func scanNow() { Task { await reports.scanNow() } }

    private func reload() { Task { await reports.reload() } }
}
