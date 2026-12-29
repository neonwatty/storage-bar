import Foundation

/// Both entry points create a fresh connection. There is no cached report or fallback scanner.
enum RoutineScan {
    private struct Reply: Decodable {
        let requestID: UUID
        let report: Data
    }

    static func read() async throws -> DailyStorageReport {
        let pair = try RoutinePair.resolve(host: Bundle.main.bundleURL)
        let connection = WorkerClient.configure(
            NSXPCConnection(serviceName: pair.service), requirement: pair.workerRequirement)
        connection.resume()
        defer { connection.invalidate() }
        let request = RoutineRequest(requestID: UUID())
        let started = Date.now
        let response = try await WorkerClient.send(request.encoded(), over: connection, timeout: .seconds(30))
        return try decode(response, for: request.requestID, started: started)
    }

    static func decode(_ response: Data, for id: UUID, started: Date) throws -> DailyStorageReport {
        let reply = try JSONDecoder().decode(Reply.self, from: response)
        let report = try DailyStorageReport.decode(reply.report)
        guard reply.requestID == id, report.complete, report.entries.isEmpty, report.confirmedPilotID == nil,
            report.observedAt >= started.addingTimeInterval(-0.001), report.isFresh(at: .now)
        else { throw WorkerWire.Failure.incompatible }
        return report
    }
}
