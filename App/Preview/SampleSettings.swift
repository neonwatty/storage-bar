import SwiftUI

struct SampleSettings: View {
    @Bindable var preview: CleanupPreview

    var body: some View {
        Form {
            Section("Minimum idle time") {
                days("Caches", value: $preview.rules.caches)
                if preview.runner == nil {
                    days("Worktrees", value: $preview.rules.worktrees)
                    days("Stopped containers", value: $preview.rules.containers)
                    days("Unused images", value: $preview.rules.images)
                }
            }
            if preview.runner == nil {
                Section("Keep") {
                    Toggle("Atlas worktrees", isOn: $preview.rules.keepsAtlasWorktrees)
                        .accessibilityLabel("Keep Atlas worktrees")
                }
                Section("Scan schedule · Simulation") {
                    Toggle("Scan daily", isOn: $preview.schedule.daily)
                        .accessibilityLabel("Scan daily")
                    if preview.schedule.daily {
                        DatePicker("Time", selection: $preview.schedule.time, displayedComponents: .hourAndMinute)
                            .accessibilityLabel("Daily scan time")
                        if let next = preview.schedule.next(after: .now) {
                            LabeledContent("Next scan", value: next.formatted(date: .abbreviated, time: .shortened))
                        }
                    }
                }
            }
        }
        .formStyle(.grouped)
    }

    private func days(_ title: String, value: Binding<Int>) -> some View {
        LabeledContent(title) {
            Stepper(value: value, in: SampleRules.days) {
                Text(value.wrappedValue == 1 ? "1 day" : "\(value.wrappedValue) days")
                    .monospacedDigit()
            }
            .fixedSize()
            .accessibilityLabel(title)
            .accessibilityValue(value.wrappedValue == 1 ? "1 day" : "\(value.wrappedValue) days")
        }
    }
}
