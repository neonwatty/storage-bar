import Foundation

struct SampleReceiptRecord: Identifiable, Sendable {
    enum Space: Sendable {
        case simulated(before: Double, after: Double)
        case observed(FixtureSpace?, FixtureSpace?)
    }

    let id: UUID
    let date: Date
    let results: [CleanupOutcome]
    let space: Space
    var requestID: UUID?

    var summary: String {
        let groups: [(String, (CleanupOutcome.Status) -> Bool)] = [
            ("removed", { $0 == .removed }),
            ("held", { if case .held = $0 { true } else { false } }),
            ("already gone", { $0 == .alreadyRemoved }),
            ("failed", { if case .failed = $0 { true } else { false } }),
            ("not run", { if case .notRun = $0 { true } else { false } }),
            ("unverified", { if case .unverified = $0 { true } else { false } })
        ]
        return groups.compactMap { label, matches in
            let count = results.count { matches($0.status) }
            return count > 0 ? "\(count) \(label)" : nil
        }
        .joined(separator: " · ")
    }
}
