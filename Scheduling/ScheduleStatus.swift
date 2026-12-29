import SwiftUI

struct ScheduleStatus: View {
    private enum Row: Hashable {
        case next(Date?)
        case last(Date?)
    }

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
        .id(Row.next(reading.next))
        LabeledContent("Last success") {
            if let date = reading.lastSuccess {
                Text(date, format: .dateTime.year().month().day().hour().minute())
            } else {
                Text("None verified")
            }
        }
        .environment(\.timeZone, DailySchedule.calendar.timeZone)
        .id(Row.last(reading.lastSuccess))
        Text(status)
            .foregroundStyle(.secondary)
        if reading.lastExitFailed {
            Label("The last scheduler process exited unsuccessfully.", systemImage: "exclamationmark.triangle")
        }
    }

    private var status: LocalizedStringResource {
        switch reading.outcome {
        case .disabled: "Daily scans are off."
        case .waiting: "Waiting for the first scheduled scan."
        case .pending: "The scan is due. Waiting for its report."
        case .missed: "Missed scan. No report arrived by the deadline. Check again after wake."
        case .late: "The daily report arrived late."
        case .alreadyPublished: "A report for this day was already saved before the scheduled time."
        case .earlierScan(late: false): "An earlier scan finished at or after the scheduled time."
        case .earlierScan(late: true): "An earlier scan published its report late."
        case .complete: "The daily report is complete."
        case .incomplete: "The latest daily report is incomplete or unreadable."
        case .unavailable: "Couldn’t verify the daily scan history."
        }
    }
}
