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
            let result = try await WorkerClient.send(data, over: connection, timeout: timeout)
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
        return WorkerClient.configure(connection, requirement: pair.workerRequirement)
    }
}
