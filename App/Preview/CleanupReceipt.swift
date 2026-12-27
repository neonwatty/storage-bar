import SwiftUI

struct CleanupReceipt: View {
    let preview: CleanupPreview

    var body: some View {
        Form {
            if preview.receipt.isEmpty {
                Text("No cleanup receipts yet")
                    .foregroundStyle(.secondary)
            } else {
                Section("Cleanup Receipt") {
                    Text(summary)
                        .font(.headline)
                    ForEach(preview.receipt) { result in
                        CleanupOutcomeRow(result: result)
                    }
                }
            }
        }
        .formStyle(.grouped)
    }

    private var summary: String {
        let removed = preview.receipt.count { $0.status == .removed }
        let alreadyRemoved = preview.receipt.count { $0.status == .alreadyRemoved }
        let held = preview.receipt.count - removed - alreadyRemoved
        return [
            removed > 0 ? "\(removed) removed" : nil,
            held > 0 ? "\(held) held" : nil,
            alreadyRemoved > 0 ? "\(alreadyRemoved) already removed" : nil
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
    }
}
