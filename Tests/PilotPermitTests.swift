import CryptoKit
import Foundation
import Testing

@testable import StorageBar

struct PilotPermitTests {
    private let registration = "fixture:app+worker+runtime"
    private let directory = FileManager.default.temporaryDirectory.resolvingSymlinksInPath()
        .appending(component: UUID().uuidString)
    private var pin: URL { directory.appending(component: "cache-pilot.pin") }
    private var used: URL { directory.appending(component: "cache-pilot.used") }
    private var permit: PilotPermit { PilotPermit(directory: directory, registration: registration) }
    private var scanner: Data {
        Data(#"{"operation":"scan","requestID":"702583C6-4DA6-4FA8-803D-9EDE6DB18595"}"#.utf8)
    }

    @Test func missingOrChangedPinCannotDispatchOrConsumeTheClaim() throws {
        defer { try? FileManager.default.removeItem(at: directory) }
        #expect(throws: WorkerWire.Failure.unavailable) { try permit.verify() }
        try createDirectory()
        #expect(throws: WorkerWire.Failure.unavailable) { try permit.prepare(scanner) }
        try writePin()
        let connection = permit
        try connection.verify()
        let request = try perform()
        try Data(String(registration.reversed()).utf8).write(to: pin)
        #expect(throws: WorkerWire.Failure.unavailable) { try connection.prepare(request) }
        #expect(!FileManager.default.fileExists(atPath: used.path))
    }

    @Test func openPermissionsOrLinkedPinsAreRejected() throws {
        defer { try? FileManager.default.removeItem(at: directory) }
        try createDirectory()
        try writePin()
        let files = FileManager.default
        try files.setAttributes([.posixPermissions: 0o644], ofItemAtPath: pin.path)
        #expect(throws: WorkerWire.Failure.unavailable) { try permit.verify() }
        try files.setAttributes([.posixPermissions: 0o600], ofItemAtPath: pin.path)
        try files.setAttributes([.posixPermissions: 0o750], ofItemAtPath: directory.path)
        #expect(throws: WorkerWire.Failure.unavailable) { try permit.verify() }
        try files.setAttributes([.posixPermissions: 0o700], ofItemAtPath: directory.path)
        try permit.verify()
        let copy = directory.appending(component: "original")
        try files.linkItem(at: pin, to: copy)
        #expect(throws: WorkerWire.Failure.unavailable) { try permit.verify() }
        try files.removeItem(at: pin)
        try files.createSymbolicLink(at: pin, withDestinationURL: copy)
        #expect(throws: WorkerWire.Failure.unavailable) { try permit.verify() }
    }

    @Test func directoryAndClaimSymlinksCannotRedirectAWritingWorker() throws {
        defer { try? FileManager.default.removeItem(at: directory) }
        try createDirectory()
        try writePin()
        let alias = directory.appending(component: "alias")
        try FileManager.default.createSymbolicLink(at: alias, withDestinationURL: directory)
        let redirected = PilotPermit(directory: alias, registration: registration)
        let request = try perform()
        #expect(throws: WorkerWire.Failure.unavailable) { try redirected.prepare(request) }
        #expect(!FileManager.default.fileExists(atPath: used.path))
        try FileManager.default.createSymbolicLink(at: used, withDestinationURL: pin)
        #expect(throws: WorkerWire.Failure.unavailable) { try permit.prepare(request) }
        #expect(try Data(contentsOf: pin) == Data(registration.utf8))
    }

    @Test func onlyOneCanonicalCacheMayEnterThePilot() throws {
        defer { try? FileManager.default.removeItem(at: directory) }
        try createDirectory()
        try writePin()
        let first = "/test/fixture/.next"
        let second = "/test/second project/.next-local"
        #expect(PilotPermit.accepts(path: first))
        #expect(PilotPermit.accepts(path: second))
        for targets in [
            [], [first, second], [first, first], ["relative/.next"], ["/test/../.next"], ["/test//.next"],
            ["/test/./.next-local"], ["/test/node_modules"], ["/test/.next/"], ["/test/line\nbreak/.next"],
            ["/test/\u{0}/.next"], ["/test/\u{202E}/.next-local"], ["/test/\u{2028}/.next"]
        ] {
            let request = try perform(targets: targets)
            #expect(throws: WorkerWire.Failure.incompatible) { try permit.prepare(request) }
        }
        let invalid = Data(#"{"operation":"scan","requestID":"invalid"}"#.utf8)
        #expect(throws: WorkerWire.Failure.incompatible) { try permit.prepare(invalid) }
        let wrongIndex = try perform(index: 1)
        #expect(throws: WorkerWire.Failure.incompatible) { try permit.prepare(wrongIndex) }
        #expect(!FileManager.default.fileExists(atPath: used.path))
        _ = try permit.prepare(perform(targets: [second]))
    }

    @Test func claimRecordsOnlyForwardedBytesAndSurvivesReconnect() throws {
        defer { try? FileManager.default.removeItem(at: directory) }
        try createDirectory()
        try writePin()
        let request = try perform()
        let forwarded = try permit.prepare(request)
        #expect(request != forwarded)
        let original = try #require(JSONSerialization.jsonObject(with: request) as? NSDictionary)
        let accepted = try #require(JSONSerialization.jsonObject(with: forwarded) as? NSDictionary)
        #expect(original == accepted)
        let digest = SHA256.hash(data: forwarded).map { String(format: "%02x", $0) }.joined()
        #expect(try Data(contentsOf: used) == Data(digest.utf8))
        let reopened = permit
        try reopened.verify()
        _ = try reopened.prepare(scanner)
        #expect(throws: WorkerWire.Failure.unavailable) { try reopened.prepare(request) }
        let different = try perform(targets: ["/other/.next-local"])
        #expect(throws: WorkerWire.Failure.unavailable) { try reopened.prepare(different) }
        _ = try reopened.prepare(scanner)
        #expect(try Data(contentsOf: used) == Data(digest.utf8))
    }

    @Test func onlyRoutineGrantsAcceptCanonicalDependencies() throws {
        defer { try? FileManager.default.removeItem(at: directory) }
        try createDirectory()
        try writePin()
        let registration = "storagebar-cache-batches-v1 fixture\n"
        let batch = PilotPermit(directory: directory, registration: registration)
        let file = directory.appending(component: "cache-batches.pin")
        try Data(registration.utf8).write(to: file)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
        for invalid in ["/project/../node_modules", "/project/node_modules.old", "/project/.cache"] {
            let request = try perform(targets: [invalid])
            #expect(throws: WorkerWire.Failure.incompatible) { try batch.prepare(request) }
        }
        let request = try perform(targets: ["/project/node_modules"])
        #expect(throws: WorkerWire.Failure.incompatible) { try permit.prepare(request) }
        #expect(!FileManager.default.fileExists(atPath: used.path))
        _ = try batch.prepare(request)
        #expect(throws: WorkerWire.Failure.unavailable) { try batch.prepare(request) }
    }

    @Test func routineClaimsAreExclusiveAndSeparateFromThePilot() throws {
        defer { try? FileManager.default.removeItem(at: directory) }
        try createDirectory()
        try writePin()
        let registration = "storagebar-cache-batches-v1 fixture\n"
        let batch = PilotPermit(directory: directory, registration: registration)
        let pair = ["/project/one/.next", "/project/two/.next-local"]
        let request = try perform(targets: pair)
        #expect(throws: WorkerWire.Failure.unavailable) { try batch.prepare(request) }
        let registrationURL = directory.appending(component: "cache-batches.pin")
        try Data(registration.utf8).write(to: registrationURL)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: registrationURL.path)
        let duplicate = try perform(targets: [pair[0], pair[0]])
        #expect(throws: WorkerWire.Failure.incompatible) { try batch.prepare(duplicate) }
        let bytes = try batch.prepare(request)
        let fields = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
        let identifier = try #require(fields["id"] as? String)
        let name = "cache-batch-\(identifier.lowercased()).used"
        let digest = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
        #expect(try Data(contentsOf: directory.appending(component: name)) == Data(digest.utf8))
        let reopened = PilotPermit(directory: directory, registration: registration)
        #expect(throws: WorkerWire.Failure.unavailable) { try reopened.prepare(request) }
        _ = try reopened.prepare(perform(targets: [pair[1]]))
        #expect(!FileManager.default.fileExists(atPath: used.path))
    }

    @Test func dedicatedContainerWorkerForwardsExactOrderedIDsOnce() throws {
        defer { try? FileManager.default.removeItem(at: directory) }
        try createDirectory()
        let registration = "storagebar-cache-batches-v1 fixture\n"
        let ordinary = PilotPermit(directory: directory, registration: registration)
        let worker = PilotPermit(directory: directory, registration: registration, containers: true)
        let file = directory.appending(component: "cache-batches.pin")
        try Data(registration.utf8).write(to: file)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
        let first = String(repeating: "f", count: 64)
        let second = String(repeating: "a", count: 64)
        let request = try perform(targets: [first, second])
        #expect(throws: WorkerWire.Failure.incompatible) { try ordinary.prepare(request) }
        #expect(throws: WorkerWire.Failure.incompatible) { try permit.prepare(request) }
        for invalid in [first, String(second.prefix(12)), second.uppercased(), "sha256:" + second, "/test/.next"] {
            let invalidRequest = try perform(targets: [first, invalid])
            #expect(throws: WorkerWire.Failure.incompatible) { try worker.prepare(invalidRequest) }
        }
        let bytes = try worker.prepare(request)
        let fields = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
        #expect(fields["targets"] as? [String] == [first, second])
        #expect(throws: WorkerWire.Failure.unavailable) { try worker.prepare(request) }
    }

    @Test func imageWorkerForwardsOnlyOneExactImageWithItsOwnOneUseClaim() throws {
        defer { try? FileManager.default.removeItem(at: directory) }
        try createDirectory()
        let registration = "storagebar-cache-batches-v1 fixture\n"
        let regular = PilotPermit(directory: directory, registration: registration, containers: true)
        let fixture = ImageFixture()
        let worker = PilotPermit(
            directory: directory, registration: registration, containers: true, binding: fixture.binding)
        let file = directory.appending(component: "cache-batches.pin")
        try Data(registration.utf8).write(to: file)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
        let message = try perform(targets: [fixture.base])
        #expect(throws: WorkerWire.Failure.incompatible) { try regular.prepare(message) }
        for selection in [
            [fixture.base, fixture.sibling], [fixture.container, fixture.base], [String(fixture.base.prefix(15))],
            [fixture.base.uppercased()], [fixture.binding.run + ":alias"]
        ] {
            let invalid = try perform(targets: selection)
            #expect(throws: WorkerWire.Failure.incompatible) { try worker.prepare(invalid) }
        }
        let bytes = try worker.prepare(message)
        let fields = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
        #expect(fields["targets"] as? [String] == [fixture.base])
        #expect(throws: WorkerWire.Failure.unavailable) { try worker.prepare(message) }
    }

    private func createDirectory() throws {
        try FileManager.default.createDirectory(
            at: directory, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
    }

    private func writePin() throws {
        try Data(registration.utf8).write(to: pin)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: pin.path)
    }

    private func perform(targets: [String] = ["/test/fixture/.next"], index: Int = 0) throws -> Data {
        let fields: [String: Any] = [
            "requestID": UUID().uuidString, "operation": "perform", "id": UUID().uuidString,
            "token": UUID().uuidString, "targets": targets, "index": index
        ]
        var message = Data("  ".utf8)
        message.append(try JSONSerialization.data(withJSONObject: fields))
        return message
    }
}
