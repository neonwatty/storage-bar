import Darwin
import Foundation

protocol JournalBatch: Codable {
    var id: UUID { get }
    var date: Date { get }
    func follows(_ previous: Self) -> Bool
}

extension FixtureBatch: JournalBatch {}

typealias FixtureJournal = ReceiptJournal<FixtureBatch>

/// Hold this lock from recovery through the last result, including any suspension between items.
final class ReceiptJournal<Batch: JournalBatch> {
    private let directory: URL
    private let descriptor: Int32

    init(base: URL) throws {
        directory = base.appending(path: "Receipts", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(
            at: base, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let flags = O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC
        let parent = open(base.path, flags)
        guard parent >= 0 else { throw Self.failure() }
        defer { close(parent) }
        guard mkdirat(parent, "Receipts", 0o700) == 0 || errno == EEXIST else { throw Self.failure() }
        let folder = openat(parent, "Receipts", flags)
        guard folder >= 0 else { throw Self.failure() }
        guard flock(folder, LOCK_EX | LOCK_NB) == 0 else {
            let error = Self.failure()
            close(folder)
            throw error
        }
        descriptor = folder
    }

    deinit { close(descriptor) }

    func history() throws -> [Batch] {
        let names = try FileManager.default.contentsOfDirectory(atPath: directory.path)
        try verifyDirectory()
        // A crash before publication can only leave a pending file. Never use it as a receipt.
        return try names.filter { !$0.hasPrefix(".pending-") && $0 != ".DS_Store" }.map(read).sorted {
            $0.date == $1.date ? $0.id.uuidString < $1.id.uuidString : $0.date > $1.date
        }
    }

    func begin(_ batch: Batch) throws {
        _ = try history()
        try publish(batch, flags: UInt32(RENAME_EXCL))
    }

    func update(_ batch: Batch) throws {
        try verifyDirectory()
        let existing = try read(filename(batch))
        guard batch.follows(existing) else { throw CocoaError(.fileReadCorruptFile) }
        try publish(batch, flags: UInt32(RENAME_SWAP))
    }

    private func filename(_ batch: Batch) -> String {
        batch.id.uuidString + ".json"
    }

    private func read(_ name: String) throws -> Batch {
        guard name.hasSuffix(".json") else { throw CocoaError(.fileReadCorruptFile) }
        let file = openat(descriptor, name, O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK)
        guard file >= 0 else { throw Self.failure() }
        defer { close(file) }
        var info = stat()
        guard fstat(file, &info) == 0, info.st_mode & S_IFMT == S_IFREG else {
            throw CocoaError(.fileReadCorruptFile)
        }
        let data = try FileHandle(fileDescriptor: file, closeOnDealloc: false).readToEnd()
        let batch = try JSONDecoder().decode(Batch.self, from: data ?? Data())
        guard name == filename(batch) else { throw CocoaError(.fileReadCorruptFile) }
        return batch
    }

    // Both operations commit with one same-directory rename. EXCL rejects replay, SWAP requires an
    // existing batch and leaves the old version at the temporary name until the deferred unlink.
    private func publish(_ batch: Batch, flags: UInt32) throws {
        let data = try JSONEncoder().encode(batch)
        let pending = ".pending-" + UUID().uuidString
        let file = openat(descriptor, pending, O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC, 0o600)
        guard file >= 0 else { throw Self.failure() }
        defer {
            close(file)
            unlinkat(descriptor, pending, 0)
        }
        let handle = FileHandle(fileDescriptor: file, closeOnDealloc: false)
        try handle.write(contentsOf: data)
        try handle.synchronize()
        guard renameatx_np(descriptor, pending, descriptor, filename(batch), flags) == 0,
            fsync(descriptor) == 0
        else { throw Self.failure() }
        try verifyDirectory()
    }

    // A lock on a detached directory no longer protects the named receipts.
    private func verifyDirectory() throws {
        var locked = stat()
        var current = stat()
        guard fstat(descriptor, &locked) == 0, lstat(directory.path, &current) == 0,
            current.st_ino == locked.st_ino, current.st_dev == locked.st_dev
        else { throw CocoaError(.fileReadUnknown) }
    }

    private static func failure() -> POSIXError {
        POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO)
    }
}
