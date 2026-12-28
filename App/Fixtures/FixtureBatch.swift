import Foundation

struct FixtureSpace: Codable, Equatable, Sendable {
    let date: Date
    let bytes: Int64

    static func measure(at url: URL) -> Self? {
        guard let values = try? url.resourceValues(forKeys: [.volumeAvailableCapacityKey]),
            let available = values.volumeAvailableCapacity, available >= 0
        else { return nil }
        return Self(date: .now, bytes: Int64(available))
    }
}

struct FixtureAttempt: Codable, Equatable, Sendable {
    enum State: Codable, Equatable {
        case pending
        case started
        case finished(CleanupOutcome.Status)
    }

    let cache: FixtureCache
    let target: SamplePlan.Target
    let identity: FixtureIdentity
    var state = State.pending
    var startedAt: Date?
    var finishedAt: Date?

    func follows(_ previous: Self) -> Bool {
        guard cache == previous.cache, identity == previous.identity, target == previous.target else { return false }
        if previous.finishedAt != nil { return self == previous }
        if let start = previous.startedAt { return startedAt == start && state != .pending }
        return true
    }

    mutating func finish(_ status: CleanupOutcome.Status) {
        state = .finished(status)
        finishedAt = .now
    }
}

struct FixtureBatch: Codable, Sendable, Identifiable, Equatable {
    let id: UUID
    let date: Date
    let workspace: UUID
    let observationID: UUID
    let scannedAt: Date
    let fingerprint: String
    let rules: SampleRules
    let before: FixtureSpace?
    var attempts: [FixtureAttempt]
    var after: FixtureSpace?
    var completedAt: Date?

    /// Journal updates may advance attempts, never rewrite approval evidence or a completed receipt.
    func follows(_ previous: Self) -> Bool {
        previous.completedAt == nil && id == previous.id && date == previous.date && workspace == previous.workspace
            && observationID == previous.observationID && scannedAt == previous.scannedAt
            && fingerprint == previous.fingerprint && rules == previous.rules && before == previous.before
            && attempts.count == previous.attempts.count
            && zip(attempts, previous.attempts).allSatisfy { $0.follows($1) }
    }

    mutating func complete(at base: URL) {
        after = FixtureSpace.measure(at: base)
        completedAt = .now
    }

    var receipt: SampleReceiptRecord {
        let results = attempts.map { attempt in
            let status: CleanupOutcome.Status
            if case .finished(let result) = attempt.state {
                status = result
            } else {
                status = .unverified("Incomplete receipt")
            }
            return CleanupOutcome(item: attempt.target.item, status: status)
        }
        return SampleReceiptRecord(id: id, date: date, results: results, space: .observed(before, after))
    }
}
