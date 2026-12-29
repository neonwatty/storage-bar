import SwiftUI

struct FixtureSettings: View {
    @Bindable var editor: PolicyEditor

    var body: some View {
        if let snapshot = editor.saved {
            Form {
                Section("Minimum idle time") {
                    days("Automated caches", value: $editor.generatedDays, minimum: 7)
                    LabeledContent("Other caches", value: "\(editor.humanDays) days")
                    days("Worktrees", value: $editor.draft.worktreeDays, minimum: editor.generatedDays)
                    days("Stopped containers", value: $editor.draft.stoppedDays, minimum: 1)
                    LabeledContent("Image review", value: "\(snapshot.imageReviewDays) days")
                        .foregroundStyle(.secondary)
                }
                Section("Keep") {
                    ForEach(snapshot.choices, id: \.self) { path in
                        Toggle(label(path), isOn: $editor[protecting: path])
                    }
                }
                Section("Always protected") {
                    ForEach(snapshot.builtInProtectedPaths, id: \.self) { path in
                        Label(label(path), systemImage: "lock")
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .formStyle(.grouped)
            .disabled(editor.saving)
        } else {
            ContentUnavailableView("Scan to check saved rules", systemImage: "arrow.clockwise")
        }
    }

    private func label(_ path: String) -> String {
        path.split(separator: "/").suffix(2).joined(separator: "/")
    }

    private func days(_ name: String, value: Binding<Int>, minimum: Int) -> some View {
        LabeledContent(name) {
            Stepper(value: value, in: minimum...Int.max) {
                Text(value.wrappedValue == 1 ? "1 day" : "\(value.wrappedValue) days")
                    .monospacedDigit()
            }
            .fixedSize()
        }
    }
}
