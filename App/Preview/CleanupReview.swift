import SwiftUI

struct CleanupReview: View {
    @State private var imageReview: SampleApproval?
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
        .sheet(item: $imageReview) { review in
            ImageConfirmation(preview: preview, approval: review)
        }
    }

    private var header: some View {
        HStack(spacing: 12) {
            if preview.runner != nil {
                Label(preview.title, systemImage: "folder")
                if preview.isRoutine, let showDailyReport {
                    Button("Daily Reports…", action: showDailyReport)
                        .disabled(preview.isBusy)
                }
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
                ForEach(CleanupPreview.Page.allCases.filter { preview.hasSettings || $0 != .settings }) { page in
                    Text(page.rawValue).tag(page)
                }
            }
            .labelsHidden()
            .pickerStyle(.segmented)
            .fixedSize()
            .disabled(preview.isBusy || preview.policy?.changed == true)
        }
        .padding(16)
    }

    @ViewBuilder
    private var content: some View {
        if preview.activity == .scanning {
            ProgressView(CleanupPreview.Activity.scanning.label)
        } else if preview.sampleUnavailable && preview.page == .history && !preview.history.isEmpty {
            CleanupHistory(preview: preview)
        } else if preview.sampleUnavailable {
            ContentUnavailableView(
                preview.unavailableTitle,
                systemImage: "exclamationmark.triangle")
        } else if preview.runner != nil, preview.activity == .cleaning {
            VStack(spacing: 16) {
                ProgressView(preview.cancelling && !preview.rescanning ? "Cancelling…" : preview.progress)
                if !preview.rescanning {
                    Button("Cancel", action: preview.cancel).disabled(preview.cancelling)
                }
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
            case .settings:
                if let editor = preview.policy {
                    FixtureSettings(editor: editor)
                } else {
                    SampleSettings(preview: preview)
                }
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
            if preview.page == .settings, let editor = preview.policy {
                PolicyActions(preview: preview, editor: editor)
            } else if preview.page == .review {
                Button("Scan Now") { Task { await preview.scan() } }
                    .disabled(preview.isBusy)
                Spacer()
                if preview.canIncludeAll, preview.included.count < preview.ready.count {
                    Button("Include All", action: preview.includeAll)
                        .disabled(preview.isBusy)
                }
                if preview.canReview, !preview.ready.isEmpty, let review = preview.review {
                    if review.items.first?.imageReferences != nil {
                        Button("Review Image…") { imageReview = review }
                            .buttonStyle(.borderedProminent)
                            .disabled(preview.isBusy)
                    } else {
                        Button(cleanLabel(count: review.items.count)) {
                            Task { await clean(review) }
                        }
                        .buttonStyle(.borderedProminent)
                        .disabled(preview.included.isEmpty || preview.isBusy)
                    }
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

    private func clean(_ review: SampleApproval) async {
        #if STORAGEBAR_LOCAL_QA
            // Leave time to try Cancel before each disposable project recheck.
            if preview.isRoutine {
                await preview.clean(reviewed: review, delay: .seconds(5))
                return
            }
        #endif
        await preview.clean(reviewed: review)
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
