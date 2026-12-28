import SwiftUI

struct CleanupReview: View {
    let preview: CleanupPreview
    let showDailyReport: (() -> Void)?

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider()
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            Divider()
            footer
        }
        .frame(minWidth: 490, minHeight: 430)
        .tint(PrototypePalette.plum)
        .task { await preview.loadSample() }
    }

    private var header: some View {
        HStack(spacing: 12) {
            if preview.fixtures != nil {
                Label(preview.usesProjects ? "Test Projects" : "Test Caches", systemImage: "folder")
            } else {
                Menu {
                    ForEach(PreviewScenario.allCases) { scenario in
                        Button(scenario.rawValue) { preview.select(scenario) }
                    }
                    if let showDailyReport {
                        Divider()
                        Button("Daily Report", action: showDailyReport)
                    }
                } label: {
                    Label("Sample Data", systemImage: "internaldrive")
                }
                .fixedSize()
                .disabled(preview.isBusy)
            }
            Spacer()
            Picker("Page", selection: Binding(get: { preview.page }, set: { preview.show($0) })) {
                ForEach(CleanupPreview.Page.allCases.filter { !preview.usesProjects || $0 != .settings }) { page in
                    Text(page.rawValue).tag(page)
                }
            }
            .labelsHidden()
            .pickerStyle(.segmented)
            .fixedSize()
            .disabled(preview.isBusy)
        }
        .padding(16)
    }

    @ViewBuilder
    private var content: some View {
        if preview.sampleUnavailable && preview.page == .history && !preview.history.isEmpty {
            CleanupHistory(preview: preview)
        } else if preview.sampleUnavailable {
            ContentUnavailableView(
                preview.fixtures == nil ? "Sample unavailable" : "Test caches unavailable",
                systemImage: "exclamationmark.triangle")
        } else if preview.fixtures != nil, preview.activity == .cleaning {
            VStack(spacing: 16) {
                ProgressView(preview.cancelling ? "Cancelling…" : preview.progress)
                Button("Cancel", action: preview.cancel).disabled(preview.cancelling)
            }
        } else if preview.plan == nil {
            ProgressView()
        } else if let activity = preview.activity {
            ProgressView(activity.label)
        } else {
            switch preview.page {
            case .review:
                if preview.canReview {
                    QuickCleanupReview(preview: preview)
                } else {
                    reviewUnavailable
                }
            case .history: CleanupHistory(preview: preview)
            case .settings: SampleSettings(preview: preview)
            }
        }
    }

    private var reviewUnavailable: some View {
        ContentUnavailableView {
            Label(preview.rulesChanged ? "Rules changed" : preview.scenario.rawValue, systemImage: "arrow.clockwise")
        } description: {
            Text(
                preview.scenario == .offline
                    ? "Reconnect OrbStack to finish scanning." : "Scan again to review current items.")
        } actions: {
            if preview.scenario == .offline {
                Button("Reconnect OrbStack") { Task { await preview.scan(reconnect: true) } }
            }
        }
    }

    private var footer: some View {
        HStack(spacing: 10) {
            if preview.page == .review {
                Button("Scan Now") { Task { await preview.scan() } }
                    .disabled(preview.isBusy)
                Spacer()
                if preview.included.count < preview.ready.count {
                    Button("Include All", action: preview.includeAll)
                        .disabled(preview.isBusy)
                }
                if preview.canReview, !preview.ready.isEmpty, let review = preview.review {
                    Button(cleanLabel(count: review.items.count)) {
                        Task { await preview.clean(reviewed: review) }
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(preview.included.isEmpty || preview.isBusy)
                }
            } else if preview.selectedReceipt != nil {
                Button("All Receipts") { preview.show(.history) }
                Spacer()
                Button("Done") { preview.show(.review) }
                    .keyboardShortcut(.defaultAction)
            } else if preview.page == .settings && preview.rulesChanged {
                Text("Scan to apply rules")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Spacer()
                Button("Scan Now") {
                    preview.show(.review)
                    Task { await preview.scan() }
                }
                .buttonStyle(.borderedProminent)
            } else {
                Spacer()
                Button("Done") { preview.show(.review) }
                    .keyboardShortcut(.defaultAction)
            }
        }
        .padding(16)
    }

    private func cleanLabel(count: Int) -> String {
        if count == 0 { return "Clean" }
        return count == 1 ? "Clean 1 item" : "Clean \(count) items"
    }
}

#Preview("Ready") {
    CleanupReview(preview: CleanupPreview(), showDailyReport: nil)
        .frame(width: 520, height: 450)
}

#Preview("OrbStack offline") {
    let preview = CleanupPreview()
    preview.select(.offline)
    return CleanupReview(preview: preview, showDailyReport: nil)
        .frame(width: 520, height: 450)
}
