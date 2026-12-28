import SwiftUI

struct ReviewSpaceRow: View {
    let available: String?
    let scannedAt: Date

    var body: some View {
        HStack {
            if let available {
                Label("\(available) available", systemImage: "internaldrive")
                    .font(.headline)
            }
            Spacer()
            Text("Scanned \(scannedAt.formatted(date: dateStyle, time: .shortened))")
                .foregroundStyle(.secondary)
        }
    }

    private var dateStyle: Date.FormatStyle.DateStyle {
        Calendar.current.isDateInToday(scannedAt) ? .omitted : .abbreviated
    }
}
