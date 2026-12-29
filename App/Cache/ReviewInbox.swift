import CryptoKit
import Darwin
import Foundation

/// The running fixture retains one suggestion in memory per observation.
/// The private FIFO carries data only while a reader is present.
final class ReviewInbox {
    private let file: Int32
    private let digest: String
    private let consumed: Set<UUID>
    private var pending: ReviewRequest?

    init?(base: URL, snapshot: Data, history: [SampleReceiptRecord]) {
        let directory = open(base.path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC)
        guard directory >= 0 else { return nil }
        defer { close(directory) }
        var info = stat()
        guard fstat(directory, &info) == 0, info.st_uid == geteuid(), info.st_mode & 0o7777 == 0o700,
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
        consumed = Set(history.compactMap(\.requestID))
        file = reader
        digest = SHA256.hash(data: snapshot).map { String(format: "%02x", $0) }.joined()
    }

    deinit { close(file) }

    func receive(plan: SamplePlan, now: Date) -> ReviewRequest? {
        if let pending, pending.deadline > now { return pending }
        pending = nil
        // Writers submit one atomic line no longer than Darwin PIPE_BUF.
        // Never wait for a partial message or buffer a queue of old requests.
        var bytes = [UInt8](repeating: 0, count: 512)
        let count = read(file, &bytes, bytes.count)
        guard count > 0, let end = bytes.prefix(count).firstIndex(of: 10) else { return nil }
        guard let next = try? ReviewRequest(message: Data(bytes[..<end]), digest: digest, plan: plan, now: now),
            !consumed.contains(next.id)
        else { return nil }
        pending = next
        return next
    }

    func check(_ approval: SampleApproval, now: Date) -> Bool {
        guard let pending, pending.id == approval.requestID else { return false }
        return pending.matches(approval, now: now)
    }
}
