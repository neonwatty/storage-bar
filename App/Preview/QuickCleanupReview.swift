import SwiftUI

struct QuickCleanupReview: View {
    @State private var detail: CleanupDetail?

    let preview: CleanupPreview

    var body: some View {
        Form {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    Text(headline)
                        .font(.title2.weight(.semibold))
                        .accessibilityAddTraits(.isHeader)
                    CleanupBatchSummary(items: preview.included)
                    if !preview.ready.isEmpty {
                        Button("Edit Selection…", action: editSelection)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 5)
            }
            if !preview.held.isEmpty {
                Section {
                    LabeledContent("Held", value: "\(preview.held.count) items")
                    Button("View Held Items…", action: viewHeld)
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
        switch count {
        case 0: return preview.ready.isEmpty ? "Nothing ready to clean" : "No items selected"
        case 1: return "1 item ready to clean"
        default: return "\(count) items ready to clean"
        }
    }

    private func editSelection() { detail = .selection }

    private func viewHeld() { detail = .held }
}
