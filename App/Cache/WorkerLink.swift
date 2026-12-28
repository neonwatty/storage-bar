import Foundation
import os

/// A new link can only be opened by a scan. Losing a reply must never
/// reconnect and dispatch an approval to a replacement scanner.
actor WorkerLink {
    typealias Connect = @Sendable () throws -> NSXPCConnection

    private let connect: Connect
    private let timeout: Duration

    private final class Channel {
        let connection: NSXPCConnection

        private let closed = OSAllocatedUnfairLock(initialState: false)
        var isOpen: Bool { closed.withLock { !$0 } }

        init(_ connection: NSXPCConnection) {
            self.connection = connection
            connection.invalidationHandler = { [closed] in closed.withLock { $0 = true } }
            connection.interruptionHandler = { [weak connection, closed] in
                closed.withLock { $0 = true }
                connection?.invalidate()
            }
            connection.resume()
        }

        deinit { connection.invalidate() }
    }

    private var channel: Channel?
    private var busy = false
    var isConnected: Bool { channel?.isOpen == true }

    init(timeout: Duration = .seconds(610), connect: @escaping Connect = WorkerLink.embedded) {
        self.timeout = timeout
        self.connect = connect
    }

    func exchange(_ request: ProjectScanner.Request) async throws -> ProjectScanner.Reply {
        guard !busy else { throw WorkerWire.Failure.unavailable }
        busy = true
        defer { busy = false }
        do {
            try Task.checkCancellation()
            if !isConnected {
                guard case .scan = request.operation else { throw WorkerWire.Failure.disconnected }
                channel = try Channel(connect())
            }
            guard let connection = channel?.connection else { throw WorkerWire.Failure.disconnected }
            let data = try JSONEncoder().encode(request)
            let result = try await send(data, over: connection)
            let response = try JSONDecoder().decode(ProjectScanner.Reply.self, from: result)
            guard response.requestID == request.requestID, response.error != true else {
                throw WorkerWire.Failure.incompatible
            }
            return response
        } catch {
            channel = nil
            throw error
        }
    }

    private static func embedded() throws -> NSXPCConnection {
        let pair = try WorkerPair.resolve(host: Bundle.main.bundleURL)
        let connection = NSXPCConnection(serviceName: pair.service)
        return configure(connection, requirement: pair.workerRequirement)
    }

    static func configure(_ connection: NSXPCConnection, requirement: String) -> NSXPCConnection {
        connection.remoteObjectInterface = NSXPCInterface(with: WorkerContract.self)
        connection.setCodeSigningRequirement(requirement)
        return connection
    }

    private func send(_ message: Data, over connection: NSXPCConnection) async throws -> Data {
        guard WorkerWire.accepts(message, version: WorkerWire.version) else { throw WorkerWire.Failure.incompatible }
        let (replies, result) = AsyncThrowingStream<Data, Error>.makeStream()
        let timer = Task { [timeout] in
            try await Task.sleep(for: timeout)
            result.finish(throwing: WorkerWire.Failure.disconnected)
        }
        defer { timer.cancel() }
        let remote = connection.remoteObjectProxyWithErrorHandler { _ in
            result.finish(throwing: WorkerWire.Failure.disconnected)
        }
        guard let proxy = remote as? WorkerContract else { throw WorkerWire.Failure.unavailable }
        proxy.exchange(message, version: WorkerWire.version) { data, replyVersion in
            guard replyVersion == WorkerWire.version, let data, !data.isEmpty,
                data.count <= WorkerWire.responseLimit
            else {
                result.finish(throwing: WorkerWire.Failure.incompatible)
                return
            }
            result.yield(data)
            result.finish()
        }
        for try await response in replies { return response }
        throw WorkerWire.Failure.disconnected
    }
}
