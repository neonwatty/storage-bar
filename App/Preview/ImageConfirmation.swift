import SwiftUI

struct ImageConfirmation: View {
    @Environment(\.dismiss) private var dismiss

    let preview: CleanupPreview
    let approval: SampleApproval

    var canConfirm: Bool {
        guard !preview.isBusy, preview.canReview, let current = preview.review else { return false }
        return current.id == approval.id && current.requestID == approval.requestID
    }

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
            if !canConfirm {
                Text("This review changed or expired. Cancel and review the image again.")
                    .foregroundStyle(.secondary)
            }
            Divider()
            HStack {
                Spacer()
                Button("Cancel", role: .cancel, action: cancel)
                    .keyboardShortcut(.cancelAction)
                Button("Clean 1 item", role: .destructive, action: approve)
                    .disabled(!canConfirm)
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
        Task {
            guard canConfirm else { return }
            dismiss()
            await preview.clean(reviewed: approval)
        }
    }
}
