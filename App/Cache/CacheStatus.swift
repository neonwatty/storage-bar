import Darwin
import Foundation

/// The CLI reads this projection. It contains no worker proofs or authority.
/// Only CacheRunner publishes, while holding the receipt journal lock.
struct CacheStatus: Encodable {
    private enum ReviewKeys: CodingKey { case observationID, policyFingerprint, engine }

    private struct Review: Encodable {
        let observationID: UUID
        let policyFingerprint: String
        let engine: String

        func encode(to encoder: Encoder) throws {
            var container = encoder.container(keyedBy: ReviewKeys.self)
            try container.encode(observationID, forKey: .observationID)
            try container.encode(policyFingerprint, forKey: .policyFingerprint)
            try container.encode(engine, forKey: .engine)
        }
    }

    private enum TargetKeys: CodingKey { case resource, target, covered, name, tags, digests }

    private struct Target: Encodable {
        let resource: String
        let target: String
        let covered: [String]?
        let name: String?
        let tags: [String]?
        let digests: [String]?

        init(_ item: CleanupItem) throws {
            resource = item.kind == .cache ? "generated-output" : item.kind.rawValue
            let prefix = resource + ":remove:"
            guard item.id.hasPrefix(prefix) else { throw CocoaError(.fileReadCorruptFile) }
            target = String(item.id.dropFirst(prefix.count))
            covered = item.kind == .worktree ? item.coveredOutputs : nil
            name = item.kind == .container ? item.name : nil
            tags = item.imageReferences?.tags
            digests = item.imageReferences?.digests
            guard item.kind != .container || item.containerID != nil,
                item.kind != .image || (item.imageID != nil && item.imageReferences != nil),
                (covered?.count ?? 0) == item.includes.count
            else { throw CocoaError(.fileReadCorruptFile) }
        }

        func encode(to encoder: Encoder) throws {
            var container = encoder.container(keyedBy: TargetKeys.self)
            try container.encode(resource, forKey: .resource)
            try container.encode(target, forKey: .target)
            try container.encodeIfPresent(covered, forKey: .covered)
            try container.encodeIfPresent(name, forKey: .name)
            try container.encodeIfPresent(tags, forKey: .tags)
            try container.encodeIfPresent(digests, forKey: .digests)
        }
    }

    private enum CandidateKeys: CodingKey { case estimatedBytes, idleDays }

    private struct Candidate: Encodable {
        let target: Target
        let estimatedBytes: Int64?
        let idleDays: Int

        func encode(to encoder: Encoder) throws {
            try target.encode(to: encoder)
            var container = encoder.container(keyedBy: CandidateKeys.self)
            try container.encode(estimatedBytes, forKey: .estimatedBytes)
            try container.encode(idleDays, forKey: .idleDays)
        }
    }

    private enum HeldKeys: CodingKey { case resource, target, reason }

    private struct Held: Encodable {
        let resource: String
        let target: String
        let reason: String

        func encode(to encoder: Encoder) throws {
            var container = encoder.container(keyedBy: HeldKeys.self)
            try container.encode(resource, forKey: .resource)
            try container.encode(target, forKey: .target)
            try container.encode(reason, forKey: .reason)
        }
    }

    private enum ReceiptKeys: CodingKey { case id, date, results, requestID }

    private struct Receipt: Encodable {
        let id: UUID
        let date: String
        let results: [Result]
        let requestID: UUID?

        init(_ receipt: SampleReceiptRecord, requests: Bool) throws {
            id = receipt.id
            requestID = requests ? receipt.requestID : nil
            date = receipt.date.formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true))
            results = try receipt.results.map(Result.init)
        }

        func encode(to encoder: Encoder) throws {
            var container = encoder.container(keyedBy: ReceiptKeys.self)
            try container.encode(id, forKey: .id)
            try container.encodeIfPresent(requestID, forKey: .requestID)
            try container.encode(date, forKey: .date)
            try container.encode(results, forKey: .results)
        }
    }

    private enum ResultKeys: CodingKey { case status, detail }

    private struct Result: Encodable {
        let target: Target
        let status: String
        let detail: String?

        init(_ result: CleanupOutcome) throws {
            target = try Target(result.item)
            detail = result.status.detail
            status =
                switch result.status {
                case .removed: "removed"
                case .alreadyRemoved: "alreadyRemoved"
                case .held: "held"
                case .failed: "failed"
                case .notRun: "notRun"
                case .unverified: "unverified"
                }
        }

        func encode(to encoder: Encoder) throws {
            try target.encode(to: encoder)
            var container = encoder.container(keyedBy: ResultKeys.self)
            try container.encode(status, forKey: .status)
            try container.encode(detail, forKey: .detail)
        }
    }

    private let observedAt: String?
    private let freeBytes: Int64?
    private let review: Review?
    private let candidates: [Candidate]
    private let held: [Held]
    private let receipts: [Receipt]
    private let requests: Bool

    init(
        history: [SampleReceiptRecord], plan: SamplePlan? = nil, space: FixtureSpace? = nil, requests: Bool = false
    ) throws {
        self.requests = requests
        receipts = try history.map { try Receipt($0, requests: requests) }
        guard let plan, let space, plan.report.complete, plan.report.isFresh(at: ReviewClock.now) else {
            observedAt = nil
            freeBytes = nil
            review = nil
            candidates = []
            held = []
            return
        }
        observedAt = Self.observationStamp(plan.report.observedAt)
        freeBytes = space.bytes
        let entries = Dictionary(grouping: plan.report.entries, by: \.id)
        review = Review(
            observationID: plan.report.observationID, policyFingerprint: plan.fingerprint, engine: plan.engine)
        // Include Caches Only alternatives in the same order as SampleApproval.
        candidates = try plan.candidates.map { candidate in
            let target = try Target(candidate.item)
            guard let entry = entries[candidate.item.id]?.first,
                candidate.action == "remove", candidate.target.utf8.elementsEqual(target.target.utf8),
                entry.estimatedBytes != nil || candidate.item.kind == .container
                    || candidate.item.imageReferences != nil
            else { throw CocoaError(.fileReadCorruptFile) }
            return Candidate(target: target, estimatedBytes: entry.estimatedBytes, idleDays: candidate.idleDays)
        }
        held = try plan.held.map { item in
            guard let entry = entries[item.id]?.first, let reason = item.status.detail else {
                throw CocoaError(.fileReadCorruptFile)
            }
            return Held(resource: entry.resource, target: entry.target, reason: reason)
        }
    }

    static func observationStamp(_ date: Date) -> String {
        // The scanner emits whole milliseconds. ISO8601FormatStyle can truncate
        // a parsed fraction by one millisecond and break exact plan matching.
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.string(from: date)
    }

    private enum CodingKeys: CodingKey {
        case schemaVersion, observedAt, freeBytes, review, candidates, held, receipts, fixtureOffsetMilliseconds
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(requests ? 6 : 5, forKey: .schemaVersion)
        try container.encode(review, forKey: .review)
        #if STORAGEBAR_ENGINE_TEST
            try container.encode(ReviewClock.fixtureOffsetMilliseconds, forKey: .fixtureOffsetMilliseconds)
        #endif
        try container.encode(observedAt, forKey: .observedAt)
        try container.encode(freeBytes, forKey: .freeBytes)
        try container.encode(candidates, forKey: .candidates)
        try container.encode(held, forKey: .held)
        try container.encode(receipts, forKey: .receipts)
    }

    @discardableResult
    func publish(at base: URL) throws -> Data {
        let directory = open(base.path, O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_DIRECTORY)
        guard directory >= 0 else { throw CocoaError(.fileWriteUnknown) }
        defer { close(directory) }
        var info = stat()
        guard fstat(directory, &info) == 0, info.st_uid == geteuid(), info.st_mode & 0o7777 == 0o700 else {
            throw CocoaError(.fileWriteNoPermission)
        }
        let name = ".status-" + UUID().uuidString
        let file = openat(directory, name, O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC, 0o600)
        guard file >= 0 else { throw CocoaError(.fileWriteUnknown) }
        defer {
            close(file)
            unlinkat(directory, name, 0)
        }
        let handle = FileHandle(fileDescriptor: file, closeOnDealloc: false)
        let data = try JSONEncoder().encode(self)
        try handle.write(contentsOf: data)
        try handle.synchronize()
        guard renameat(directory, name, directory, "status.json") == 0, fsync(directory) == 0 else {
            throw CocoaError(.fileWriteUnknown)
        }
        return data
    }
}
