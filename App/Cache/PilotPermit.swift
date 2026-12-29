import CryptoKit
import Darwin
import Foundation

/// The installation record identifies the exact staged binaries. Only an
/// approved request can create the one-use claim, even across worker launches.
struct PilotPermit: Sendable {
    let directory: URL
    let registration: String
    let worktrees: Bool
    let containers: Bool
    let policy: Bool
    let binding: WorkerPair.Binding?
    var images: Bool { containers && !worktrees && binding?.valid(images: true) == true }

    var batches: Bool { registration.hasPrefix("storagebar-cache-batches-v1 ") }
    private var pin: String { batches ? "cache-batches.pin" : "cache-pilot.pin" }

    init(
        directory: URL, registration: String, worktrees: Bool = false, containers: Bool = false,
        binding: WorkerPair.Binding? = nil, policy: Bool = false
    ) {
        // Foundation shortens these two system paths. Pass their physical
        // spelling through to Node without resolving any user-owned links.
        let path = directory.path
        if path.hasPrefix("/tmp/") || path.hasPrefix("/var/") {
            self.directory = URL(fileURLWithPath: "/private" + path, isDirectory: true)
        } else {
            self.directory = directory
        }
        self.registration = registration
        self.worktrees = worktrees
        self.containers = containers
        self.binding = binding
        self.policy = policy && !worktrees && !containers && binding == nil
    }

    struct PolicyRules: Codable, Equatable, Sendable {
        var generatedDays: Int
        var worktreeDays: Int
        var stoppedDays: Int
        var protectedPaths: [String]
    }

    struct PolicyEdit: Codable, Equatable, Sendable {
        let expected: String
        let editable: PolicyRules
    }

    private struct Request: Codable {
        let requestID: String
        let operation: String
        let id: UUID?
        let token: String?
        let targets: [String]?
        let index: Int?
        let policy: PolicyEdit?

        func valid(for permit: PilotPermit) -> Bool {
            guard UUID(uuidString: requestID) != nil else { return false }
            let noApproval = id == nil && token == nil && targets == nil && index == nil
            if let policy {
                return permit.policy && permit.batches && noApproval && operation == "savePolicy"
                    && policy.expected.wholeMatch(of: /[a-f0-9]{64}/) != nil
            }
            if operation == "scan" { return noApproval }
            guard operation == "perform", id != nil, let index,
                let token, UUID(uuidString: token) != nil,
                let targets, targets.indices.contains(index), permit.batches || targets.count == 1
            else { return false }
            return Set(targets).count == targets.count
                && targets.allSatisfy {
                    PilotPermit.accepts(
                        path: $0, batches: permit.batches, worktrees: permit.worktrees,
                        containers: permit.containers, images: permit.images && targets.count == 1)
                }
        }
    }

    static func accepts(
        path: String, batches: Bool = false, worktrees: Bool = false, containers: Bool = false, images: Bool = false
    ) -> Bool {
        if containers {
            guard batches && !worktrees else { return false }
            return path.wholeMatch(of: /[a-f0-9]{64}/) != nil
                || (images && path.wholeMatch(of: /sha256:[a-f0-9]{64}/) != nil)
        }
        let cache = path.hasSuffix("/.next") || path.hasSuffix("/.next-local")
        let root =
            worktrees
            && path.range(
                of: #"/storage-apply-[a-zA-Z0-9]{6}/(fixture|second project)$"#,
                options: .regularExpression) != nil
        guard path.hasPrefix("/"), cache || (batches && (path.hasSuffix("/node_modules") || root)),
            path.rangeOfCharacter(from: .controlCharacters.union(.newlines)) == nil
        else { return false }
        return !path.dropFirst().split(separator: "/", omittingEmptySubsequences: false).contains {
            $0.isEmpty || $0 == "." || $0 == ".."
        }
    }

    func verify() throws {
        let folder = try registeredDirectory()
        close(folder)
    }

    func prepare(_ message: Data) throws -> Data {
        let request = try JSONDecoder().decode(Request.self, from: message)
        guard request.valid(for: self)
        else { throw WorkerWire.Failure.incompatible }
        // Re-encode once so the checked fields and the scanner's input cannot differ.
        let bytes = try JSONEncoder().encode(request)
        guard WorkerWire.accepts(bytes, version: WorkerWire.version) else { throw WorkerWire.Failure.incompatible }
        let folder = try registeredDirectory()
        defer { close(folder) }
        // The first request binds the scan token, approval ID and entire ordered
        // selection. The scanner alone advances the cursor on this connection.
        if let id = request.id, request.index == 0 {
            let name = batches ? "cache-batch-\(id.uuidString.lowercased()).used" : "cache-pilot.used"
            let digest = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
            try claim(folder, name: name, digest: digest)
        }
        return bytes
    }

    private func registeredDirectory() throws -> Int32 {
        guard let real = realpath(directory.path, nil) else { throw WorkerWire.Failure.unavailable }
        defer { free(real) }
        guard String(cString: real) == directory.path else { throw WorkerWire.Failure.unavailable }
        let flags = O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK
        let folder = open(directory.path, flags | O_DIRECTORY)
        guard folder >= 0 else { throw WorkerWire.Failure.unavailable }
        do {
            var info = stat()
            guard fstat(folder, &info) == 0, info.st_uid == geteuid(), info.st_mode & 0o7777 == 0o700 else {
                throw WorkerWire.Failure.unavailable
            }
            let file = openat(folder, pin, flags)
            guard file >= 0 else { throw WorkerWire.Failure.unavailable }
            defer { close(file) }
            let expected = Data(registration.utf8)
            guard fstat(file, &info) == 0, info.st_mode & S_IFMT == S_IFREG, info.st_nlink == 1,
                info.st_uid == geteuid(), info.st_mode & 0o7777 == 0o600, info.st_size == expected.count,
                try FileHandle(fileDescriptor: file, closeOnDealloc: false).read(upToCount: expected.count + 1)
                    == expected
            else { throw WorkerWire.Failure.unavailable }
            return folder
        } catch {
            close(folder)
            throw error
        }
    }

    private func claim(_ folder: Int32, name: String, digest: String) throws {
        let descriptor = openat(folder, name, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0o600)
        guard descriptor >= 0 else { throw WorkerWire.Failure.unavailable }
        defer { close(descriptor) }
        let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: false)
        try handle.write(contentsOf: Data(digest.utf8))
        try handle.synchronize()
        guard fsync(folder) == 0 else { throw WorkerWire.Failure.unavailable }
        // An uncertain save also consumes the attempt. Never remove the claim.
        try verify()
    }
}
