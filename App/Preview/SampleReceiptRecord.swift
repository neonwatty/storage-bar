import Foundation

struct SampleReceiptRecord: Identifiable {
    let id = UUID()
    let date: Date
    let results: [CleanupOutcome]
    let availableBefore: Double
    let availableAfter: Double

    var reclaimed: Double { max(0, availableAfter - availableBefore) }

    var summary: String {
        let groups: [(String, (CleanupOutcome.Status) -> Bool)] = [
            ("removed", { $0 == .removed }),
            ("held", { if case .held = $0 { true } else { false } }),
            ("already gone", { $0 == .alreadyRemoved }),
            ("failed", { if case .failed = $0 { true } else { false } }),
            ("not run", { $0 == .notRun })
        ]
        return groups.compactMap { label, matches in
            let count = results.count { matches($0.status) }
            return count > 0 ? "\(count) \(label)" : nil
        }
        .joined(separator: " · ")
    }
}
