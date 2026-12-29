import SwiftUI

struct ScheduleStatus: View {
    let reading: ScheduleReading

    var body: some View {
        LabeledContent("Next scan") {
            if let next = reading.next {
                Text(next, format: .dateTime.month().day().hour().minute())
            } else {
                Text("Off")
            }
        }
        .environment(\.timeZone, DailySchedule.calendar.timeZone)
        LabeledContent("Last success") {
            if let date = reading.lastSuccess {
                Text(date, format: .dateTime.year().month().day().hour().minute())
            } else {
                Text("None verified")
            }
        }
        .environment(\.timeZone, DailySchedule.calendar.timeZone)
        Text(status)
            .foregroundStyle(.secondary)
    }

    private var status: LocalizedStringResource {
        switch reading.outcome {
        case .disabled: "Daily scans are off."
        case .waiting: "Waiting for the first scheduled scan."
        case .pending: "The scan is due. Waiting for its report."
        case .missed: "Missed scan. The scheduled report hasn’t arrived. Check again after wake."
        case .late: "The daily report arrived late."
        case .alreadyPublished: "A report for this day was already saved before the scheduled time."
        case .complete: "The daily report is complete."
        case .failed: "The last scheduled scan failed."
        case .incomplete: "The latest daily report is incomplete or unreadable."
        case .unavailable: "Couldn’t verify the daily scan history."
        }
    }
}
