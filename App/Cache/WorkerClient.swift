import Foundation

enum WorkerClient {
    static func configure(_ connection: NSXPCConnection, requirement: String) -> NSXPCConnection {
        connection.remoteObjectInterface = NSXPCInterface(with: WorkerContract.self)
        connection.setCodeSigningRequirement(requirement)
        return connection
    }

    nonisolated(nonsending) static func send(
        _ message: Data, over connection: NSXPCConnection, timeout: Duration
    ) async throws -> Data {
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
