import Darwin
import Foundation

enum FixtureCache: String, Codable, CaseIterable, Sendable {
    case build
    case local

    var name: String {
        switch self {
        case .build: ".next"
        case .local: ".next-local"
        }
    }
}

struct FixtureIdentity: Codable, Equatable, Sendable {
    fileprivate struct Node: Codable, Equatable, Sendable {
        let device: Int32
        let inode: UInt64
        let birthSeconds: Int
        let birthNanos: Int

        static func == (lhs: Self, rhs: Self) -> Bool {
            lhs.device == rhs.device && lhs.inode == rhs.inode && lhs.birthSeconds == rhs.birthSeconds
                && lhs.birthNanos == rhs.birthNanos
        }

        init(_ info: stat) {
            device = info.st_dev
            inode = info.st_ino
            birthSeconds = info.st_birthtimespec.tv_sec
            birthNanos = info.st_birthtimespec.tv_nsec
        }
    }

    fileprivate let parent: Node
    private let cache: Node
    private let modifiedNanos: Int
    let lastActivity: Date

    static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.parent == rhs.parent && lhs.cache == rhs.cache && lhs.modifiedNanos == rhs.modifiedNanos
            && lhs.lastActivity == rhs.lastActivity
    }

    fileprivate init(parent: Node, cache: stat) {
        self.parent = parent
        self.cache = Node(cache)
        let modified = cache.st_mtimespec
        modifiedNanos = modified.tv_nsec
        lastActivity = Date(timeIntervalSince1970: Double(modified.tv_sec) + Double(modified.tv_nsec) / 1e9)
    }
}

/// The only writable targets are two empty directories under exclusive, app-created parents.
/// Names never come from the report or receipt.
struct FixtureDisk: Sendable {
    enum Conflict: Error { case changed, interrupted }

    let base: URL
    let workspace: UUID
    private let pending = ".removing"
    private let flags = O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC

    func url(for cache: FixtureCache) -> URL {
        base.appending(component: "\(workspace.uuidString)-\(cache.rawValue)").appending(component: cache.name)
    }

    func prepare(_ cache: FixtureCache, lastActivity: Date) throws -> FixtureIdentity {
        let seconds = lastActivity.timeIntervalSince1970
        guard let whole = Int(exactly: seconds.rounded(.down)) else { throw Conflict.changed }
        let stamp = timespec(tv_sec: whole, tv_nsec: Int((seconds - Double(whole)) * 1e9))
        let parent = try openParent(cache, create: true)
        defer { close(parent) }
        guard mkdirat(parent, cache.name, 0o700) == 0 else { throw failure() }
        let target = openat(parent, cache.name, flags)
        guard target >= 0 else { throw failure() }
        defer { close(target) }
        guard futimens(target, [stamp, stamp]) == 0 else { throw failure() }
        return try identity(of: target, under: parent)
    }

    /// A missing parent or unfinished move cannot establish absence.
    func inspect(_ cache: FixtureCache, matching expected: FixtureIdentity) throws -> FixtureIdentity? {
        let parent = try openParent(cache)
        defer { close(parent) }
        if try FixtureIdentity.Node(info(parent)) != expected.parent {
            throw Conflict.changed
        }
        let result = try read(cache.name, under: parent)
        var entry = stat()
        guard fstatat(parent, pending, &entry, AT_SYMLINK_NOFOLLOW) != 0 else { throw Conflict.interrupted }
        guard errno == ENOENT else { throw failure() }
        return result
    }

    func remove(_ cache: FixtureCache, matching expected: FixtureIdentity) throws {
        let parent = try openParent(cache)
        defer { close(parent) }
        guard try read(cache.name, under: parent) == expected else { throw Conflict.changed }

        // Claim this name without clobbering a prior interrupted attempt. Revalidate the
        // claimed object before removing it, and never overwrite a replacement on rollback.
        let exclusive = UInt32(RENAME_EXCL)
        guard renameatx_np(parent, cache.name, parent, pending, exclusive) == 0 else {
            if errno == EEXIST { throw Conflict.interrupted }
            throw failure()
        }
        do {
            guard try read(pending, under: parent) == expected else { throw Conflict.changed }
            guard unlinkat(parent, pending, AT_REMOVEDIR) == 0 else { throw failure() }
        } catch {
            guard renameatx_np(parent, pending, parent, cache.name, exclusive) == 0 else {
                throw Conflict.interrupted
            }
            throw error
        }
    }

    private func openParent(_ cache: FixtureCache, create: Bool = false) throws -> Int32 {
        let root = open(base.path, flags)
        guard root >= 0 else { throw failure() }
        defer { close(root) }
        let name = url(for: cache).deletingLastPathComponent().lastPathComponent
        if create, mkdirat(root, name, 0o700) != 0 { throw failure() }
        let parent = openat(root, name, flags)
        guard parent >= 0 else { throw failure() }
        return parent
    }

    private func read(_ name: String, under parent: Int32) throws -> FixtureIdentity? {
        let target = openat(parent, name, flags)
        guard target >= 0 else {
            if errno == ENOENT { return nil }
            throw failure()
        }
        defer { close(target) }
        return try identity(of: target, under: parent)
    }

    private func identity(of target: Int32, under parent: Int32) throws -> FixtureIdentity {
        let copy = dup(target)
        guard copy >= 0 else { throw failure() }
        guard let directory = fdopendir(copy) else {
            let error = failure()
            close(copy)
            throw error
        }
        defer { closedir(directory) }
        errno = 0
        while let entry = readdir(directory) {
            let name = withUnsafeBytes(of: entry.pointee.d_name) {
                String(bytes: $0.prefix(Int(entry.pointee.d_namlen)), encoding: .utf8)
            }
            guard name == "." || name == ".." else { throw Conflict.changed }
            errno = 0
        }
        guard errno == 0 else { throw failure() }
        return try FixtureIdentity(parent: .init(info(parent)), cache: info(target))
    }

    private func info(_ descriptor: Int32) throws -> stat {
        var result = stat()
        guard fstat(descriptor, &result) == 0 else { throw failure() }
        return result
    }

    private func failure() -> any Error {
        switch errno {
        case ELOOP, ENOTDIR, ENOTEMPTY, EEXIST: Conflict.changed
        default: POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO)
        }
    }
}
