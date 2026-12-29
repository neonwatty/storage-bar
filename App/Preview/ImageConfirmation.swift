import SwiftUI

struct ImageConfirmation: View {
    @Environment(\.dismiss) private var dismiss

    let preview: CleanupPreview
    let approval: SampleApproval

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Remove this image?")
                .font(.title2.bold())
                .accessibilityAddTraits(.isHeader)
            Text("Removes the image and all listed references from this Mac. Shared layers may stay.")
            ScrollView {
                if let item = approval.items.first {
                    ImageEffectLabel(item: item)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            Text("Space reclaimed is unknown.").foregroundStyle(.secondary)
            Divider()
            HStack {
                Spacer()
                Button("Cancel", role: .cancel, action: cancel)
                    .keyboardShortcut(.cancelAction)
                Button("Clean 1 item", role: .destructive, action: approve)
                    .disabled(preview.isBusy || !preview.canReview || preview.review?.id != approval.id)
            }
        }
        .padding()
        .frame(width: 460, height: 390)
    }

    private func cancel() {
        preview.cancelImageReview(approval.id)
        dismiss()
    }

    private func approve() {
        dismiss()
        Task { await preview.clean(reviewed: approval) }
    }
}
