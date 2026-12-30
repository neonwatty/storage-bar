import Darwin
import Foundation

actor ScopeStore {
    private let home: URL
    nonisolated let practice: Bool

    init(home: URL, practice: Bool = false) {
        self.home = home
        self.practice = practice
    }

    private var folder: URL { home.appending(path: ".config/engineering-managers") }
    private var locks: URL { home.appending(path: ".local/state/storagebar") }
    private var file: URL { folder.appending(component: "maintenance.json") }

    func load() throws -> ScopeDocument {
        if practice {
            for directory in [folder, locks] {
                try FileManager.default.createDirectory(
                    at: directory, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
            }
            try checkDirectory(folder)
            if !FileManager.default.fileExists(atPath: file.path) {
                let example = """
                    {"repositories":[{"path":"/Demo/Notes","worktreeRoots":["/Demo/Branches"]}],
                     "protectedPaths":["/Demo/Branches/Release"],"orbStack":true}
                    """
                try create(Data(example.utf8), at: file)
            }
        }
        return try ScopeDocument(read())
    }

    func save(_ draft: ScanScope, replacing previous: ScopeDocument) throws -> ScopeDocument {
        try checkDirectory(locks)
        let lock = try openFile(locks.appending(component: "inventory.lock"), flags: O_RDWR | O_CREAT)
        defer { close(lock) }
        guard flock(lock, LOCK_EX | LOCK_NB) == 0 else { throw ScopeError.busy }
        guard try read() == previous.source else { throw ScopeError.stale }
        let result = try previous.changing(to: draft)
        let temporary = folder.appending(component: ".scope-\(UUID().uuidString)")
        try create(result.source, at: temporary)
        defer { unlink(temporary.path) }
        guard try read() == previous.source else { throw ScopeError.stale }
        guard rename(temporary.path, file.path) == 0, try read() == result.source else { throw ScopeError.write }
        return result
    }

    func selectedPath(_ folder: URL, for selection: ScanScope.Selection) throws -> String {
        let path = folder.resolvingSymlinksInPath().path
        guard !practice, path != "/", !ScanScope.includes(path, home.path),
            try URL(filePath: path).resourceValues(forKeys: [.isDirectoryKey]).isDirectory == true
        else { throw ScopeError.invalidPath }
        if selection == .repository {
            let protected = [".codex/worktree-recovery", "Library/Developer/CoreSimulator", ".android/avd"]
            guard !protected.contains(where: { ScanScope.includes(home.appending(path: $0).path, path) }) else {
                throw ScopeError.builtIn
            }
            var info = stat()
            guard lstat(path + "/.git", &info) == 0, info.st_mode & S_IFMT == S_IFDIR else {
                throw ScopeError.repository
            }
        }
        return path
    }

    private func checkDirectory(_ url: URL) throws {
        let descriptor = open(url.path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW_ANY)
        guard descriptor >= 0 else { throw ScopeError.unsafe }
        defer { close(descriptor) }
        var info = stat()
        guard fstat(descriptor, &info) == 0, info.st_uid == geteuid(), info.st_mode & 0o077 == 0 else {
            throw ScopeError.unsafe
        }
    }

    private func openFile(_ url: URL, flags: Int32) throws -> Int32 {
        let descriptor = open(url.path, flags | O_NOFOLLOW_ANY | O_NONBLOCK, 0o600)
        guard descriptor >= 0 else { throw ScopeError.unsafe }
        var info = stat()
        guard fstat(descriptor, &info) == 0, info.st_uid == geteuid(), info.st_nlink == 1,
            info.st_mode & S_IFMT == S_IFREG, info.st_mode & 0o777 == 0o600
        else {
            close(descriptor)
            throw ScopeError.unsafe
        }
        return descriptor
    }

    private func read() throws -> Data {
        try checkDirectory(folder)
        let descriptor = try openFile(file, flags: O_RDONLY)
        defer { close(descriptor) }
        let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: false)
        return try handle.readToEnd() ?? Data()
    }

    private func create(_ data: Data, at url: URL) throws {
        let descriptor = try openFile(url, flags: O_WRONLY | O_CREAT | O_EXCL)
        defer { close(descriptor) }
        do {
            let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: false)
            try handle.write(contentsOf: data)
            try handle.synchronize()
        } catch {
            unlink(url.path)
            throw ScopeError.write
        }
    }
}
