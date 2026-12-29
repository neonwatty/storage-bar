import SwiftUI

struct CleanupReceipt: View {
    let receipt: SampleReceiptRecord
    let warning: String?

    var body: some View {
        Form {
            Section("Cleanup Receipt") {
                VStack(alignment: .leading, spacing: 5) {
                    Text(receipt.summary)
                        .font(.title2.weight(.semibold))
                        .accessibilityAddTraits(.isHeader)
                    Text(receipt.date.formatted(date: .abbreviated, time: .standard))
                        .foregroundStyle(.secondary)
                }
                if let warning {
                    Label(warning, systemImage: "exclamationmark.triangle")
                }
                switch receipt.space {
                case .simulated(let before, let after):
                    LabeledContent("Space freed", value: "\(gigabytes(max(0, after - before))) GB")
                    LabeledContent("Available after cleanup", value: "\(gigabytes(after)) GB")
                case .observed(let before, let after):
                    let sizes = receipt.results.compactMap(\.item.gigabytes)
                    let estimate =
                        sizes.count == receipt.results.count ? CleanupItem.estimate(sizes.reduce(0, +)) : "Unknown"
                    LabeledContent("Estimated size", value: estimate)
                    measurement("Available before", before)
                    measurement("Available at verification", after)
                }
            }
            Section("Items") {
                ForEach(receipt.results) { result in
                    CleanupOutcomeRow(result: result, showStatus: true)
                }
            }
        }
        .formStyle(.grouped)
    }

    private func measurement(_ title: String, _ space: FixtureSpace?) -> some View {
        LabeledContent {
            if let space {
                Text(space.bytes.formatted(.byteCount(style: .file)))
            } else {
                Text("Unavailable")
            }
        } label: {
            Text(title)
            if let space { Text(space.date.formatted(date: .abbreviated, time: .standard)) }
        }
    }

    private func gigabytes(_ value: Double) -> String {
        value.formatted(.number.precision(.fractionLength(1)))
    }
}
