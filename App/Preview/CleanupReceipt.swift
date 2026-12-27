import SwiftUI

struct CleanupReceipt: View {
    let receipt: SampleReceiptRecord

    var body: some View {
        Form {
            Section("Cleanup Receipt") {
                VStack(alignment: .leading, spacing: 5) {
                    Text(receipt.summary)
                        .font(.title2.weight(.semibold))
                        .accessibilityAddTraits(.isHeader)
                    Text(receipt.date.formatted(date: .abbreviated, time: .shortened))
                        .foregroundStyle(.secondary)
                }
                LabeledContent("Space freed", value: "\(gigabytes(receipt.reclaimed)) GB")
                LabeledContent("Available after cleanup", value: "\(gigabytes(receipt.availableAfter)) GB")
            }
            Section("Items") {
                ForEach(receipt.results) { result in
                    CleanupOutcomeRow(result: result, showStatus: true)
                }
            }
        }
        .formStyle(.grouped)
    }

    private func gigabytes(_ value: Double) -> String {
        value.formatted(.number.precision(.fractionLength(1)))
    }
}
