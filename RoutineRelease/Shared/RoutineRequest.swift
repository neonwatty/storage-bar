import Foundation

struct RoutineRequest: Decodable, Sendable {
    let requestID: UUID

    func encoded() throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        return try encoder.encode(["operation": "scan", "requestID": requestID.uuidString])
    }

    /// Require one canonical frame. Extra fields, duplicate keys and all approval requests fail closed.
    static func validate(_ message: Data) throws {
        guard let input = try? JSONDecoder().decode(Self.self, from: message), try input.encoded() == message
        else { throw WorkerWire.Failure.incompatible }
    }
}
