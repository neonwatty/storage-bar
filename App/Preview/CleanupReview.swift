import SwiftUI

struct CleanupReview: View {
    let preview: CleanupPreview
    let showDailyReport: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            if preview.showsReceipt {
                CleanupReceipt(preview: preview)
            } else if preview.scenario.canReview {
                QuickCleanupReview(preview: preview)
            } else {
                ContentUnavailableView(
                    preview.scenario.rawValue, systemImage: "exclamationmark.circle",
                    description: Text(preview.scenario.message))
            }
            Divider()
            footer
        }
        .frame(minWidth: 465, minHeight: 345)
        .tint(PrototypePalette.plum)
    }

    private var footer: some View {
        HStack {
            Text("Sample data")
                .font(.caption)
                .foregroundStyle(.secondary)
            Button("Daily Report", action: showDailyReport)
            Spacer()
            if preview.showsReceipt {
                Button("Done", action: preview.showReview)
                    .keyboardShortcut(.defaultAction)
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

    private var cleanLabel: String {
        let count = preview.included.count
        if count == 0 { return "Clean" }
        return count == 1 ? "Clean 1 item" : "Clean \(count) items"
    }
}
