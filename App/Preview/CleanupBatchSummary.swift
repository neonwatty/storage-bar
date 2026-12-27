import SwiftUI

struct CleanupBatchSummary: View {
    let items: [CleanupItem]

    var body: some View {
        if !items.isEmpty {
            VStack(alignment: .leading, spacing: 3) {
                Text(scope)
                Text(estimate)
            }
            .font(.subheadline)
            .foregroundStyle(.secondary)
        }
    }

    private var scope: String {
        CleanupItem.Kind.allCases.compactMap { kind in
            let count = items.count { $0.kind == kind }
            return count > 0 ? kind.countLabel(count) : nil
        }
        .joined(separator: " · ")
    }

    private var estimate: String {
        let sizes = items.compactMap(\.gigabytes)
        let unknownCount = items.count - sizes.count
        let total = sizes.reduce(0, +).formatted(.number.precision(.fractionLength(1)))
        return [
            sizes.isEmpty ? nil : "≈\(total) GB estimated",
            unknownCount == 0 ? nil : "\(unknownCount) unknown"
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
    }
}
