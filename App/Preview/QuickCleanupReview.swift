import SwiftUI

struct QuickCleanupReview: View {
    @State private var detail: CleanupDetail?

    let preview: CleanupPreview

    var body: some View {
        Form {
            Section {
                HStack {
                    Label(
                        "\(preview.availableGB.formatted(.number.precision(.fractionLength(1)))) GB available",
                        systemImage: "internaldrive"
                    )
                    .font(.headline)
                    Spacer()
                    Text("Scanned \(preview.scannedAt.formatted(date: .omitted, time: .shortened))")
                        .foregroundStyle(.secondary)
                }
            }
            Section {
                VStack(alignment: .leading, spacing: 7) {
                    Text(headline)
                        .font(.title2.weight(.semibold))
                        .accessibilityAddTraits(.isHeader)
                    CleanupBatchSummary(items: preview.included)
                    if !preview.ready.isEmpty {
                        Button("Edit Selection…") { detail = .selection }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 4)
            }
            if !preview.held.isEmpty {
                Section {
                    LabeledContent {
                        Button("View Items…") { detail = .held }
                            .accessibilityLabel("View held items")
                    } label: {
                        Text("Held")
                        Text("\(preview.held.count) items")
                    }
                }
            }
        }
        .formStyle(.grouped)
        .sheet(item: $detail) { detail in
            CleanupDetailSheet(detail: detail, preview: preview)
        }
    }

    private var headline: String {
        let count = preview.included.count
        if count > 0 && count < preview.ready.count {
            return count == 1 ? "1 item selected" : "\(count) items selected"
        }
        switch count {
        case 0: return preview.ready.isEmpty ? "Nothing to clean" : "No items selected"
        case 1: return "1 item ready"
        default: return "\(count) items ready"
        }
    }
}
