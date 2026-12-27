import SwiftUI

struct CleanupDetailSheet: View {
    @Environment(\.dismiss) private var dismiss

    let detail: CleanupDetail
    let preview: CleanupPreview

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(detail.title)
                .font(.headline)
                .padding([.top, .horizontal], 16)
                .accessibilityAddTraits(.isHeader)
            Form {
                CleanupDetailRows(detail: detail, preview: preview)
            }
            .formStyle(.grouped)
            Divider()
            HStack {
                Spacer()
                Button("Done", action: dismiss.callAsFunction)
                    .keyboardShortcut(.defaultAction)
            }
            .padding(16)
        }
        .frame(width: 430, height: 340)
    }
}
