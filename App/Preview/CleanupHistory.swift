import SwiftUI

struct CleanupHistory: View {
    let preview: CleanupPreview

    var body: some View {
        if let receipt = preview.selectedReceipt {
            CleanupReceipt(receipt: receipt, warning: preview.latestScanWarning(for: receipt))
        } else if preview.history.isEmpty {
            ContentUnavailableView("No cleanup yet", systemImage: "clock")
        } else {
            Form {
                Section("Receipts") {
                    ForEach(preview.history) { receipt in
                        LabeledContent {
                            Button("View…") { preview.showReceipt(receipt) }
                                .accessibilityLabel("View receipt, \(receipt.summary)")
                        } label: {
                            Text(receipt.date.formatted(date: .abbreviated, time: .standard))
                            Text(receipt.summary)
                        }
                    }
                }
            }
            .formStyle(.grouped)
        }
    }
}
