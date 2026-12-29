import Foundation
import Testing

@testable import StorageBar

struct PolicyPermitTests {
    @Test func onlyPolicyRehearsalForwardsEditsAndNeverClaimsCleanup() throws {
        #expect(!WorkerPair.testingPolicy)
        let files = FileManager.default
        let root = files.temporaryDirectory.resolvingSymlinksInPath().appending(component: UUID().uuidString)
        try files.createDirectory(
            at: root, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        defer { try? files.removeItem(at: root) }
        let registration = "storagebar-cache-batches-v1 fixture\n"
        let pin = root.appending(component: "cache-batches.pin")
        try Data(registration.utf8).write(to: pin)
        try files.setAttributes([.posixPermissions: 0o600], ofItemAtPath: pin.path)
        let ordinary = PilotPermit(directory: root, registration: registration)
        let fixture = PilotPermit(directory: root, registration: registration, policy: true)
        let update = PilotPermit.PolicyEdit(
            expected: String(repeating: "b", count: 64),
            editable: .init(generatedDays: 9, worktreeDays: 14, stoppedDays: 7, protectedPaths: []))
        let edit = try JSONSerialization.jsonObject(with: JSONEncoder().encode(update))
        var request: [String: Any] = [
            "requestID": UUID().uuidString, "operation": "savePolicy", "policy": edit
        ]
        let data = try JSONSerialization.data(withJSONObject: request)
        #expect(throws: WorkerWire.Failure.incompatible) { try ordinary.prepare(data) }
        let binding = ImageFixture().binding
        for other in [
            PilotPermit(directory: root, registration: registration, worktrees: true, policy: true),
            PilotPermit(directory: root, registration: registration, containers: true, policy: true),
            PilotPermit(directory: root, registration: registration, binding: binding, policy: true),
            PilotPermit(directory: root, registration: registration, containers: true, binding: binding, policy: true)
        ] {
            #expect(throws: WorkerWire.Failure.incompatible) { try other.prepare(data) }
        }
        _ = try fixture.prepare(data)
        request["id"] = UUID().uuidString
        let mixed = try JSONSerialization.data(withJSONObject: request)
        #expect(throws: WorkerWire.Failure.incompatible) { try fixture.prepare(mixed) }
        #expect(try files.contentsOfDirectory(atPath: root.path) == ["cache-batches.pin"])
        try Data("changed".utf8).write(to: pin)
        #expect(throws: WorkerWire.Failure.unavailable) { try fixture.prepare(data) }
    }
}
