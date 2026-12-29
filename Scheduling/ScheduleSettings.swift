import SwiftUI

/// Embed these sections in a Settings form. Only the isolated app supplies a scheduler.
struct ScheduleSettings: View {
    @Bindable var model: ScheduleSettingsModel

    var body: some View {
        Section("Scan schedule") {
            if let reading = model.reading {
                Toggle("Scan daily", isOn: $model.daily)
                DatePicker("Time", selection: $model.time, displayedComponents: .hourAndMinute)
                    .accessibilityLabel("Daily scan time")
                    .environment(\.timeZone, DailySchedule.calendar.timeZone)
                LabeledContent("Time zone", value: DailySchedule.zone)
                HStack {
                    if model.pending != nil { Text("Unsaved changes").foregroundStyle(.secondary) }
                    Spacer()
                    Button("Save Schedule", action: save)
                        .disabled(model.pending == nil)
                }
                ScheduleStatus(reading: reading)
            } else if let issue = model.issue {
                Label(message(issue), systemImage: "exclamationmark.triangle")
            } else {
                ProgressView("Checking the schedule…")
            }
            Button(model.pending == nil ? "Refresh" : "Discard Changes and Refresh", action: reload)
        }
        .disabled(model.busy)
        .task { await model.monitor() }
        .onReceive(NSWorkspace.shared.notificationCenter.publisher(for: NSWorkspace.didWakeNotification)) { _ in
            Task { await model.refresh() }
        }
    }

    private func save() { Task { await model.save() } }

    private func reload() { Task { await model.reload() } }

    private func message(_ issue: ScheduleError) -> LocalizedStringResource {
        switch issue {
        case .stale: "The schedule changed. Refresh before editing."
        case .updateFailedAndRestored: "The edit failed. The previous schedule was restored. Refresh to check it."
        case .recoveryUnverified: "Couldn’t verify recovery. Check the job before editing again."
        case .unverifiedJob, .invalidTime: "Schedule unavailable. Check the job and Phoenix time zone, then refresh."
        }
    }
}
