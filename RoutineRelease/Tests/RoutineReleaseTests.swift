import Foundation
import Testing

struct RoutineReleaseTests {
    @Test func requestHasNoClockPathOrExecutionOperation() throws {
        let id = UUID()
        let request = RoutineRequest(requestID: id)
        let scan = try request.encoded()
        try RoutineRequest.validate(scan)
        for extra in [
            #""offset":0"#, #""now":"tomorrow""#, #""targets":["/sample/.next"]"#, #""operation":"perform""#
        ] {
            let altered = Data("{\(extra),".utf8) + scan.dropFirst()
            #expect(throws: WorkerWire.Failure.incompatible) { try RoutineRequest.validate(altered) }
        }
        let perform = Data(#"{"operation":"perform","requestID":"\#(id)"}"#.utf8)
        #expect(throws: WorkerWire.Failure.incompatible) { try RoutineRequest.validate(perform) }
    }

    @Test func reportMustBeFreshEmptyAndBoundToTheRequest() throws {
        let id = UUID()
        let start = Date.now
        let response = try reply(id, observed: .now)
        let accepted = try RoutineScan.decode(response, for: id, started: start)
        #expect(accepted.complete && accepted.ready.isEmpty)
        #expect(throws: WorkerWire.Failure.incompatible) {
            try RoutineScan.decode(response, for: UUID(), started: start)
        }
        for sample in [
            try reply(id, observed: start.addingTimeInterval(-10)),
            try reply(id, observed: start.addingTimeInterval(3600)),
            try reply(id, observed: .now, item: true)
        ] {
            #expect(throws: WorkerWire.Failure.incompatible) {
                try RoutineScan.decode(sample, for: id, started: start)
            }
        }
    }

    private func reply(_ id: UUID, observed: Date, item: Bool = false) throws -> Data {
        let row: [String: Any] = [
            "resource": "generated-output", "decision": "candidate",
            "action": "remove", "target": "/example/.next", "reasons": []
        ]
        let data = try JSONSerialization.data(
            withJSONObject: [
                "mode": "plan", "schemaVersion": 2,
                "observedAt": observed.ISO8601Format(Date.ISO8601FormatStyle(includingFractionalSeconds: true)),
                "activity": ["available": true], "disk": ["freeBytes": 1],
                "issues": [], "entries": item ? [row] : []
            ] as [String: Any])
        return try JSONSerialization.data(withJSONObject: [
            "requestID": id.uuidString, "report": data.base64EncodedString()
        ])
    }
}
