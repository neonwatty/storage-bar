import Darwin
import Foundation
import Synchronization

/// One private scanner per worker connection. The two URLs come only from
/// the worker's bundle. A failed exchange permanently retires this session.
final class WorkerProcess: Sendable {
    enum Failure: Error {
        case closed
        case invalidFrame
        case unavailable
        case timeout
    }

    private let process: Process
    private let input: FileHandle
    private let output: FileHandle
    private let ended = DispatchSemaphore(value: 0)
    private let streamLock = NSLock()
    private let closed = Mutex(false)
    private let timeout: Duration

    private let prepare: @Sendable (Data) throws -> Data

    init(
        executable: URL, script: URL, timeout: Duration = .seconds(600),
        arguments: [String]? = nil, environment: [String: String] = [:],
        prepare: @escaping @Sendable (Data) throws -> Data = { $0 }
    ) throws {
        let requests = Pipe()
        let replies = Pipe()
        let writer = requests.fileHandleForWriting
        let reader = replies.fileHandleForReading
        try Self.nonblocking(writer.fileDescriptor)
        try Self.nonblocking(reader.fileDescriptor)
        guard fcntl(writer.fileDescriptor, F_SETNOSIGPIPE, 1) == 0 else { throw Failure.unavailable }

        let child = Process()
        child.executableURL = executable
        child.arguments = arguments ?? [script.path]
        child.currentDirectoryURL = FileManager.default.temporaryDirectory
        child.environment = environment
        child.standardInput = requests
        child.standardOutput = replies
        child.standardError = FileHandle.nullDevice
        child.terminationHandler = { [ended] _ in ended.signal() }
        try child.run()
        self.process = child
        self.input = writer
        self.output = reader
        self.timeout = timeout
        self.prepare = prepare
    }

    deinit { close() }

    func exchange(_ message: Data) throws -> Data {
        try streamLock.withLock {
            guard !isClosed else { throw Failure.closed }
            do {
                let deadline = ContinuousClock.now.advanced(by: timeout)
                guard WorkerWire.accepts(message, version: WorkerWire.version)
                else { throw Failure.invalidFrame }
                var frame = try prepare(message)
                frame.append(10)
                try writeFrame(frame, until: deadline)
                let response = try readFrame(until: deadline)
                guard !isClosed else { throw Failure.closed }
                return response
            } catch {
                if claimClose() { finish() }
                throw error
            }
        }
    }

    func close() {
        // Wake an active exchange before waiting for exclusive descriptor ownership.
        if claimClose() { streamLock.withLock { finish() } }
    }

    private var isClosed: Bool { closed.withLock { $0 } }

    private func claimClose() -> Bool {
        closed.withLock { flag in
            guard !flag else { return false }
            flag = true
            return true
        }
    }

    private func finish() {
        // EOF lets the scanner retire its private test projects on normal disconnect.
        try? input.close()
        try? output.close()
        if process.isRunning, ended.wait(timeout: .now() + .milliseconds(500)) == .timedOut {
            process.terminate()
        }
    }

    private static func nonblocking(_ descriptor: Int32) throws {
        let flags = fcntl(descriptor, F_GETFL)
        guard flags >= 0, fcntl(descriptor, F_SETFL, flags | O_NONBLOCK) == 0 else { throw Failure.unavailable }
    }

    private func wait(_ descriptor: Int32, event: Int32, until deadline: ContinuousClock.Instant) throws {
        var channel = pollfd(fd: descriptor, events: Int16(event), revents: 0)
        while !isClosed {
            guard ContinuousClock.now < deadline else { throw Failure.timeout }
            // Bound cancellation latency even if the scanner stops mid-line.
            let result = poll(&channel, 1, 50)
            if result < 0, errno != EINTR { throw Failure.unavailable }
            if result > 0 {
                guard channel.revents & Int16(event) != 0 else { throw Failure.unavailable }
                guard !isClosed else { throw Failure.closed }
                guard ContinuousClock.now < deadline else { throw Failure.timeout }
                return
            }
        }
        throw Failure.closed
    }

    private func writeFrame(_ frame: Data, until deadline: ContinuousClock.Instant) throws {
        let descriptor = input.fileDescriptor
        try frame.withUnsafeBytes { bytes in
            guard let base = bytes.baseAddress else { throw Failure.invalidFrame }
            var sent = 0
            while sent < bytes.count {
                try wait(descriptor, event: POLLOUT, until: deadline)
                let count = Darwin.write(descriptor, base.advanced(by: sent), bytes.count - sent)
                if count < 0, errno == EINTR || errno == EAGAIN { continue }
                guard count > 0 else { throw Failure.unavailable }
                sent += count
            }
        }
    }

    private func readFrame(until deadline: ContinuousClock.Instant) throws -> Data {
        var response = Data()
        var buffer = [UInt8](repeating: 0, count: 32_768)
        let descriptor = output.fileDescriptor
        while true {
            try wait(descriptor, event: POLLIN, until: deadline)
            let count = Darwin.read(descriptor, &buffer, buffer.count)
            if count < 0, errno == EINTR || errno == EAGAIN { continue }
            guard count > 0 else { throw Failure.unavailable }
            let chunk = buffer.prefix(count)
            let complete = chunk.last == 10
            let content = chunk.dropLast(complete ? 1 : 0)
            guard response.count + content.count <= WorkerWire.responseLimit,
                !content.contains(13), !content.contains(10)
            else { throw Failure.invalidFrame }
            response.append(contentsOf: content)
            if complete {
                guard !response.isEmpty else { throw Failure.invalidFrame }
                return response
            }
        }
    }
}
