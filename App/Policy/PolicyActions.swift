import SwiftUI

struct PolicyActions: View {
    let preview: CleanupPreview
    let editor: PolicyEditor

    var body: some View {
        if editor.saving {
            Spacer()
            ProgressView().controlSize(.small)
            Text("Saving…")
        } else if editor.changed {
            Spacer()
            Button("Cancel", action: editor.cancel)
            Button("Save") { Task { await editor.save() } }
                .buttonStyle(.borderedProminent)
                .keyboardShortcut(.defaultAction)
        } else if editor.requiresScan {
            Text(editor.uncertain ? "Save unconfirmed" : "Rules saved")
                .foregroundStyle(.secondary)
            Spacer()
            Button("Scan Now", action: scan)
                .buttonStyle(.borderedProminent)
                .disabled(preview.isBusy)
        } else {
            Spacer()
            Button("Done") { preview.show(.review) }
                .keyboardShortcut(.defaultAction)
        }
    }

    private func scan() {
        preview.show(.review)
        Task { await preview.scan() }
    }
}
