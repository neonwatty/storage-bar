import SwiftUI

struct CleanupReview: View {
    @State private var layout = ReviewLayout.quick
    @State private var tab = CleanupDetail.selection

    let preview: CleanupPreview

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Picker("Layout", selection: $layout) {
                    ForEach(ReviewLayout.allCases) { option in
                        Text(option.rawValue).tag(option)
                    }
                }
                .pickerStyle(.segmented)
                .labelsHidden()
                Spacer(minLength: 10)
                Button("Reset Sample", action: reset)
            }
            .controlSize(.small)
            .padding(12)
            Divider()
            if preview.showsReceipt {
                CleanupReceipt(preview: preview)
            } else if preview.scenario.canReview {
                review
            } else {
                ContentUnavailableView(
                    preview.scenario.rawValue, systemImage: "exclamationmark.circle",
                    description: Text(preview.scenario.message))
            }
            Divider()
            footer
        }
        .frame(minWidth: 465, minHeight: 370)
        .tint(PrototypePalette.plum)
        .onChange(of: layout) { preview.showReview() }
    }

    private var footer: some View {
        HStack {
            Text("Sample data")
                .font(.caption)
                .foregroundStyle(.secondary)
            Spacer()
            if preview.showsReceipt {
                Button("Done", action: preview.showReview)
                    .keyboardShortcut(.defaultAction)
            } else if layout == .tabs && tab == .held {
                if !preview.ready.isEmpty {
                    Button("Review Ready", action: showReadyTab)
                }
            } else {
                if preview.included.count < preview.ready.count {
                    Button("Include All", action: preview.includeAll)
                }
                Button(cleanLabel, role: .destructive, action: preview.clean)
                    .buttonStyle(.borderedProminent)
                    .disabled(preview.included.isEmpty)
            }
        }
        .padding(16)
    }

    @ViewBuilder
    private var review: some View {
        switch layout {
        case .quick: QuickCleanupReview(preview: preview)
        case .tabs: TabbedCleanupReview(detail: $tab, preview: preview)
        case .categories: CategoryCleanupReview(preview: preview)
        }
    }

    private var cleanLabel: String {
        let count = preview.included.count
        if count == 0 { return "Clean" }
        return count == 1 ? "Clean 1 item" : "Clean \(count) items"
    }

    private func showReadyTab() { tab = .selection }

    private func reset() {
        showReadyTab()
        preview.select(.ready)
    }
}
