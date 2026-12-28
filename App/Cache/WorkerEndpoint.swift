import Foundation
import Synchronization

/// A connection owns one scanner. Never start a subprocess merely because a
/// peer connected. XPC checks its code requirement on the first message.
final class WorkerEndpoint: NSObject, WorkerContract, Sendable {
    typealias Start = @Sendable () throws -> WorkerProcess

    private struct State {
        var process: WorkerProcess?
        var busy = false
        var closed = false
    }

    private let state = Mutex(State())
    private let start: Start

    init(start: @escaping Start) {
        self.start = start
    }

    func exchange(_ message: Data, version: Int, reply: @escaping @Sendable (Data?, Int) -> Void) {
        guard WorkerWire.accepts(message, version: version), reserve() else {
            reply(nil, WorkerWire.version)
            return
        }
        DispatchQueue.global(qos: .utility).async { [self] in
            do {
                let result = try scanner().exchange(message)
                let closed = state.withLock {
                    $0.busy = false
                    return $0.closed
                }
                reply(closed ? nil : result, WorkerWire.version)
            } catch {
                close()
                reply(nil, WorkerWire.version)
            }
        }
    }

    func close() {
        let process = state.withLock {
            $0.closed = true
            return $0.process
        }
        process?.close()
    }

    private func reserve() -> Bool {
        state.withLock {
            guard !$0.closed, !$0.busy else { return false }
            $0.busy = true
            return true
        }
    }

    private func scanner() throws -> WorkerProcess {
        try state.withLock {
            guard !$0.closed else { throw WorkerWire.Failure.disconnected }
            if let process = $0.process { return process }
            let process = try start()
            $0.process = process
            return process
        }
    }
}

final class WorkerListener: NSObject, NSXPCListenerDelegate {
    private let requirement: String
    private let start: WorkerEndpoint.Start

    init(requirement: String, start: @escaping WorkerEndpoint.Start) {
        self.requirement = requirement
        self.start = start
    }

    func listener(_ listener: NSXPCListener, shouldAcceptNewConnection connection: NSXPCConnection) -> Bool {
        guard connection.effectiveUserIdentifier == geteuid() else { return false }
        let endpoint = WorkerEndpoint(start: start)
        connection.setCodeSigningRequirement(requirement)
        connection.exportedInterface = NSXPCInterface(with: WorkerContract.self)
        connection.exportedObject = endpoint
        connection.invalidationHandler = { endpoint.close() }
        connection.interruptionHandler = { [weak connection] in
            connection?.invalidate()
            endpoint.close()
        }
        connection.resume()
        return true
    }
}
