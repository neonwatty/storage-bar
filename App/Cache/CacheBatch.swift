import Foundation

struct CacheBatch: JournalBatch, Sendable, Equatable {
    struct Result: Codable, Sendable, Equatable {
        let status: CleanupOutcome.Status
        let date: Date

        static func == (lhs: Self, rhs: Self) -> Bool {
            lhs.date == rhs.date && lhs.status == rhs.status
        }
    }

    struct Attempt: Codable, Sendable, Equatable {
        let target: SamplePlan.Target
        var startedAt: Date?
        var result: Result?

        func follows(_ previous: Self) -> Bool {
            guard target == previous.target else { return false }
            if previous.result != nil { return self == previous }
            return previous.startedAt == nil || startedAt == previous.startedAt
        }

        mutating func finish(_ status: CleanupOutcome.Status, at time: Date = ReviewClock.now) {
            result = Result(status: status, date: max(startedAt ?? time, time))
        }
    }

    let id: UUID
    let date: Date
    let requestID: UUID?
    let observationID: UUID
    let scannedAt: Date
    let fingerprint: String
    let engine: String
    let rules: SampleRules
    let before: FixtureSpace?
    var attempts: [Attempt]
    private(set) var after: FixtureSpace?
    private(set) var completedAt: Date?

    init(_ approval: SampleApproval, base: URL) {
        id = approval.id
        requestID = approval.requestID
        date = ReviewClock.now
        observationID = approval.plan.report.observationID
        scannedAt = approval.scannedAt
        fingerprint = approval.plan.fingerprint
        engine = approval.plan.engine
        rules = approval.rules
        before = FixtureSpace.measure(at: base)
        attempts = approval.targets.map { Attempt(target: $0) }
    }

    func follows(_ previous: Self) -> Bool {
        previous.completedAt == nil && id == previous.id && requestID == previous.requestID && date == previous.date
            && observationID == previous.observationID && scannedAt == previous.scannedAt
            && fingerprint == previous.fingerprint && engine == previous.engine
            && rules == previous.rules && before == previous.before
            && attempts.count == previous.attempts.count
            && zip(attempts, previous.attempts).allSatisfy { $0.follows($1) }
    }

    /// A started request may have had an effect, even if the scanner never replied.
    /// Completing a batch records uncertainty and never sends another request.
    mutating func complete(at base: URL, pending: CleanupOutcome.Status = .notRun("Interrupted")) {
        // Recovery can precede the first scan that restores the fixture clock.
        // Use the last recorded instant as a lower bound without advancing any scan.
        let time = attempts.reduce(max(date, ReviewClock.now)) { latest, attempt in
            max(latest, attempt.startedAt ?? latest, attempt.result?.date ?? latest)
        }
        for index in attempts.indices where attempts[index].result == nil {
            attempts[index].finish(
                attempts[index].startedAt == nil ? pending : .unverified("Interrupted during cleanup"), at: time)
        }
        after = FixtureSpace.measure(at: base)
        completedAt = time
    }

    var receipt: SampleReceiptRecord {
        let results = attempts.map { attempt in
            CleanupOutcome(
                item: attempt.target.item,
                status: attempt.result?.status ?? .unverified("Incomplete receipt"))
        }
        return SampleReceiptRecord(
            id: id, date: date, results: results, space: .observed(before, after), requestID: requestID)
    }
}
