import Darwin
import Foundation

/// The CLI reads this projection. It contains no worker proofs or authority.
/// Only CacheRunner publishes, while holding the receipt journal lock.
struct CacheStatus: Encodable {
    private enum ReadyKeys: CodingKey { case resource, target, estimatedBytes, idleDays }

    private struct Ready: Encodable {
        let resource: String?
        let target: String
        let estimatedBytes: Int64
        let idleDays: Int

        func encode(to encoder: Encoder) throws {
            var container = encoder.container(keyedBy: ReadyKeys.self)
            try container.encodeIfPresent(resource, forKey: .resource)
            try container.encode(target, forKey: .target)
            try container.encode(estimatedBytes, forKey: .estimatedBytes)
            try container.encode(idleDays, forKey: .idleDays)
        }
    }

    private enum HeldKeys: CodingKey { case resource, target, reason }

    private struct Held: Encodable {
        let resource: String?
        let target: String
        let reason: String

        func encode(to encoder: Encoder) throws {
            var container = encoder.container(keyedBy: HeldKeys.self)
            try container.encodeIfPresent(resource, forKey: .resource)
            try container.encode(target, forKey: .target)
            try container.encode(reason, forKey: .reason)
        }
    }

    private enum ReceiptKeys: CodingKey { case id, date, results }

    private struct Receipt: Encodable {
        let id: UUID
        let date: String
        let results: [Result]

        init(_ receipt: SampleReceiptRecord) throws {
            id = receipt.id
            date = receipt.date.formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true))
            results = try receipt.results.map(Result.init)
        }

        func encode(to encoder: Encoder) throws {
            var container = encoder.container(keyedBy: ReceiptKeys.self)
            try container.encode(id, forKey: .id)
            try container.encode(date, forKey: .date)
            try container.encode(results, forKey: .results)
        }
    }

    private enum ResultKeys: CodingKey { case resource, target, status, detail }

    private struct Result: Encodable {
        let resource: String?
        let target: String
        let status: String
        let detail: String?

        init(_ result: CleanupOutcome) throws {
            resource = result.item.kind == .worktree ? "worktree" : nil
            let prefix = resource == nil ? "generated-output:remove:" : "worktree:remove:"
            guard result.id.hasPrefix(prefix) else { throw CocoaError(.fileReadCorruptFile) }
            target = String(result.id.dropFirst(prefix.count))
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
            var container = encoder.container(keyedBy: ResultKeys.self)
            try container.encodeIfPresent(resource, forKey: .resource)
            try container.encode(target, forKey: .target)
            try container.encode(status, forKey: .status)
            try container.encode(detail, forKey: .detail)
        }
    }

    private let observedAt: String?
    private let freeBytes: Int64?
    private let ready: [Ready]
    private let held: [Held]
    private let receipts: [Receipt]

    init(history: [SampleReceiptRecord], plan: SamplePlan? = nil, space: FixtureSpace? = nil) throws {
        receipts = try history.map(Receipt.init)
        guard let plan, let space, plan.report.complete, plan.report.isFresh(at: ReviewClock.now) else {
            observedAt = nil
            freeBytes = nil
            ready = []
            held = []
            return
        }
        observedAt = plan.report.observedAt.formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true))
        freeBytes = space.bytes
        let entries = Dictionary(grouping: plan.report.entries, by: \.id)
        let covered = plan.candidates.reduce(into: Set<String>()) { $0.formUnion($1.item.includes) }
        ready = try plan.candidates.filter { !covered.contains($0.item.id) }.map { candidate in
            guard let bytes = entries[candidate.item.id]?.first?.estimatedBytes else {
                throw CocoaError(.fileReadCorruptFile)
            }
            return Ready(
                resource: candidate.item.kind == .worktree ? "worktree" : nil,
                target: candidate.target, estimatedBytes: bytes, idleDays: candidate.idleDays)
        }
        held = try plan.held.map { item in
            guard let path = entries[item.id]?.first?.target, let reason = item.status.detail else {
                throw CocoaError(.fileReadCorruptFile)
            }
            return Held(resource: item.item.kind == .worktree ? "worktree" : nil, target: path, reason: reason)
        }
    }

    private enum CodingKeys: CodingKey { case schemaVersion, observedAt, freeBytes, ready, held, receipts }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        let mixed =
            ready.contains { $0.resource != nil } || held.contains { $0.resource != nil }
            || receipts.contains { $0.results.contains { $0.resource != nil } }
        try container.encode(mixed ? 2 : 1, forKey: .schemaVersion)
        try container.encode(observedAt, forKey: .observedAt)
        try container.encode(freeBytes, forKey: .freeBytes)
        try container.encode(ready, forKey: .ready)
        try container.encode(held, forKey: .held)
        try container.encode(receipts, forKey: .receipts)
    }

    func publish(at base: URL) throws {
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
        try handle.write(contentsOf: JSONEncoder().encode(self))
        try handle.synchronize()
        guard renameat(directory, name, directory, "status.json") == 0, fsync(directory) == 0 else {
            throw CocoaError(.fileWriteUnknown)
        }
    }
}
