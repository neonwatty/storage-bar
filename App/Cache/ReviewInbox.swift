import CryptoKit
import Darwin
import Foundation

/// The running fixture retains one suggestion in memory per observation.
/// The private FIFO carries data only while a reader is present.
final class ReviewInbox {
    private let file: Int32
    private let publication: ReviewPublication
    private let digest: String
    private let consumed: Set<UUID>
    private var line = Data()
    private var pending: ReviewRequest?

    init?(base: URL, snapshot: Data, history: [SampleReceiptRecord]) {
        let directory = open(base.path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC)
        guard directory >= 0 else { return nil }
        defer { close(directory) }
        var info = stat()
        guard fstat(directory, &info) == 0, info.st_uid == geteuid(), info.st_mode & 0o7777 == 0o700,
            let publication = ReviewPublication(directory: directory),
            mkfifoat(directory, "review.fifo", 0o600) == 0 || errno == EEXIST
        else { return nil }
        let reader = openat(directory, "review.fifo", O_RDONLY | O_NONBLOCK | O_NOFOLLOW | O_CLOEXEC)
        guard reader >= 0 else { return nil }
        guard fstat(reader, &info) == 0, info.st_mode & S_IFMT == S_IFIFO,
            info.st_uid == geteuid(), info.st_nlink == 1, info.st_mode & 0o7777 == 0o600
        else {
            close(reader)
            return nil
        }
        self.publication = publication
        consumed = Set(history.compactMap(\.requestID))
        file = reader
        digest = SHA256.hash(data: snapshot).map { String(format: "%02x", $0) }.joined()
    }

    deinit { close(file) }

    func receive(plan: SamplePlan, now: Date) -> ReviewRequest? {
        // Hold a shared journal lock across the identity check and destructive
        // read. A superseded reader must leave the new writer's requests alone.
        guard publication.isCurrent, publication.lock() else { return nil }
        defer { publication.unlock() }
        guard publication.isCurrent else { return nil }
        if let pending, pending.deadline > now { return pending }
        pending = nil
        // Atomic writes can share a read or cross a read boundary. Bound each
        // poll and keep only a partial line, never a queue of suggestions.
        var bytes = [UInt8](repeating: 0, count: 512)
        for _ in 0..<2 {
            let count = read(file, &bytes, bytes.count)
            guard count > 0 else { break }
            for byte in bytes.prefix(count) {
                if byte == 10 {
                    finishLine(plan: plan, now: now)
                } else if line.count < 512 {
                    line.append(byte)
                }
            }
            if pending != nil { break }
        }
        return pending
    }

    private func finishLine(plan: SamplePlan, now: Date) {
        defer { line.removeAll(keepingCapacity: true) }
        // A full 512 bytes without the required newline is already too long.
        guard pending == nil, line.count < 512,
            let next = try? ReviewRequest(message: line, digest: digest, plan: plan, now: now),
            !consumed.contains(next.id)
        else { return }
        pending = next
    }

    func check(_ approval: SampleApproval, now: Date) -> Bool {
        // CacheRunner already holds the exclusive journal lock for dispatch.
        guard publication.isCurrent, let pending, pending.id == approval.requestID else { return false }
        return pending.matches(approval, now: now)
    }
}

/// CacheStatus replaces status.json atomically under the receipt journal lock.
/// Keep the original inode open so a later publication cannot reuse its identity.
private struct ReviewPublication {
    private let status: FileHandle
    private let journal: FileHandle
    private let published: stat

    init?(directory: Int32) {
        let flags = O_RDONLY | O_NONBLOCK | O_NOFOLLOW | O_CLOEXEC
        let file = openat(directory, "status.json", flags)
        guard file >= 0 else { return nil }
        status = FileHandle(fileDescriptor: file, closeOnDealloc: true)
        var info = stat()
        guard fstat(file, &info) == 0, info.st_mode & S_IFMT == S_IFREG, info.st_uid == geteuid(),
            info.st_nlink == 1, info.st_mode & 0o7777 == 0o600
        else { return nil }
        published = info
        let folder = openat(directory, "Receipts", flags | O_DIRECTORY)
        guard folder >= 0 else { return nil }
        journal = FileHandle(fileDescriptor: folder, closeOnDealloc: true)
    }

    var isCurrent: Bool {
        var info = stat()
        return fstat(status.fileDescriptor, &info) == 0 && info.st_nlink == 1
            && info.st_ctimespec.tv_sec == published.st_ctimespec.tv_sec
            && info.st_ctimespec.tv_nsec == published.st_ctimespec.tv_nsec
    }

    func lock() -> Bool { flock(journal.fileDescriptor, LOCK_SH | LOCK_NB) == 0 }
    func unlock() { flock(journal.fileDescriptor, LOCK_UN) }
}
