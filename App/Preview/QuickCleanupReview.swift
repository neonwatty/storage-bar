import SwiftUI

struct QuickCleanupReview: View {
    @State private var detail: CleanupDetail?

    let preview: CleanupPreview

    var body: some View {
        Form {
            Section {
                ReviewSpaceRow(
                    available: preview.available,
                    scannedAt: preview.scannedAt)
            }
            Section {
                VStack(alignment: .leading, spacing: 7) {
                    Text(headline)
                        .font(.title2.weight(.semibold))
                        .accessibilityAddTraits(.isHeader)
                    if preview.fixtures != nil && !preview.usesProjects {
                        Text("Empty test folders · Sample sizes").foregroundStyle(.secondary)
                    }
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
                    ReviewHeldRow(count: preview.held.count) { detail = .held }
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
