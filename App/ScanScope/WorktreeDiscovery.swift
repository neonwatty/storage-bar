import Darwin
import Foundation

/// Reads registrations only. The scanner decides which worktrees may be inspected.
enum WorktreeDiscovery {
    enum Failure: LocalizedError {
        case unavailable, timedOut

        var errorDescription: String? {
            switch self {
            case .unavailable: "Couldn’t read linked worktrees. Check the repository and refresh."
            case .timedOut: "Git took too long to list worktrees. Try refreshing."
            }
        }
    }

    static func paths(in repository: String) throws -> [String] {
        guard ScanScope.valid(repository) else { throw Failure.unavailable }
        let marker = open(repository + "/.git", O_RDONLY | O_DIRECTORY | O_NOFOLLOW_ANY | O_CLOEXEC)
        guard marker >= 0 else { throw Failure.unavailable }
        defer { close(marker) }

        let process = Process()
        let pipe = Pipe()
        let ended = DispatchSemaphore(value: 0)
        process.executableURL = URL(filePath: "/usr/bin/git")
        process.arguments = ["-C", repository, "-c", "core.fsmonitor=false", "worktree", "list", "--porcelain", "-z"]
        process.environment = [
            "PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "GIT_TERMINAL_PROMPT": "0", "GIT_OPTIONAL_LOCKS": "0",
            "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null"
        ]
        process.standardInput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        process.standardOutput = pipe
        process.terminationHandler = { _ in ended.signal() }
        do {
            try process.run()
        } catch {
            throw Failure.unavailable
        }
        defer { if process.isRunning { process.terminate() } }
        let deadline = DispatchTime.now() + .seconds(5)
        let data = try read(pipe.fileHandleForReading.fileDescriptor, until: deadline)
        guard ended.wait(timeout: deadline) == .success else { throw Failure.timedOut }
        guard process.terminationReason == .exit, process.terminationStatus == 0 else { throw Failure.unavailable }
        return try parse(data, repository: repository)
    }

    private static func read(_ descriptor: Int32, until deadline: DispatchTime) throws -> Data {
        var result = Data()
        var buffer = [UInt8](repeating: 0, count: 32_768)
        var channel = pollfd(fd: descriptor, events: Int16(POLLIN), revents: 0)
        while DispatchTime.now() < deadline {
            let ready = poll(&channel, 1, 100)
            if ready == 0 || (ready < 0 && errno == EINTR) { continue }
            guard ready > 0, channel.revents & Int16(POLLIN | POLLHUP) != 0 else { throw Failure.unavailable }
            let count = Darwin.read(descriptor, &buffer, buffer.count)
            if count < 0, errno == EINTR { continue }
            if count == 0 { return result }
            guard count > 0, result.count + count <= 4_194_304 else { throw Failure.unavailable }
            result.append(contentsOf: buffer.prefix(count))
        }
        throw Failure.timedOut
    }

    static func parse(_ data: Data, repository: String) throws -> [String] {
        guard let text = String(data: data, encoding: .utf8), text.hasSuffix("\0\0") else {
            throw Failure.unavailable
        }
        let records = text.components(separatedBy: "\0\0").dropLast()
        var paths: [String] = []
        var seen = Set<Data>()
        for record in records {
            let fields = record.components(separatedBy: "\0")
            guard fields.count >= 3, fields[0].hasPrefix("worktree "),
                fields[1].wholeMatch(of: /HEAD (?:[0-9a-f]{40}|[0-9a-f]{64})/) != nil,
                fields[2] == "detached" || fields[2].hasPrefix("branch refs/"),
                fields.dropFirst(3).allSatisfy({ $0.wholeMatch(of: /(?:locked|prunable)(?: [\s\S]*)?/) != nil })
            else { throw Failure.unavailable }
            let path = String(fields[0].dropFirst("worktree ".count))
            guard ScanScope.valid(path), seen.insert(path.scanPathID).inserted else { throw Failure.unavailable }
            paths.append(path)
        }
        guard paths.first?.scanPathID == repository.scanPathID else { throw Failure.unavailable }
        return Array(paths.dropFirst())
    }
}
