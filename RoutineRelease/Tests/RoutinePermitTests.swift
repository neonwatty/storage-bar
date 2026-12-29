import Foundation
import Testing

struct RoutinePermitTests {
    private let registration =
        "storagebar-routine-read-only-v1" + String(repeating: " " + String(repeating: "a", count: 40), count: 3) + "\n"
    private let root = FileManager.default.temporaryDirectory.resolvingSymlinksInPath()
        .appending(component: UUID().uuidString)
    private var state: URL { root.appending(component: "RoutineState") }
    private var pin: URL { state.appending(component: "routine.pin") }
    private var host: URL { root.appending(component: "StorageBar.app") }
    private var permit: RoutinePermit { RoutinePermit(host: host, registration: registration) }

    @Test func systemPathAliasesHaveOnePhysicalSpelling() {
        for path in ["/tmp/StorageBar.app", "/var/folders/StorageBar.app"] {
            let alias = URL(fileURLWithPath: path, isDirectory: true)
            let physical = RoutinePair.physical(alias)
            #expect(physical.path == "/private" + path)
            #expect(RoutinePair.physical(physical).path == physical.path)
        }
    }

    @Test func rejectsTestManifestOrOtherBuildIdentity() {
        let suffix = String(repeating: "a", count: 32)
        let id = "me.neonwatty.storagebar.routine" + suffix
        let name = "StorageBarRoutine." + suffix
        let keys = ["CFBundleIdentifier", "StorageBarRoutine"]
        #expect(RoutinePair.matches(identifier: id, parent: name, keys: keys))
        #expect(!RoutinePair.matches(identifier: id, parent: name + "b", keys: keys))
        for other in ["me.neonwatty.storagebar", "me.neonwatty.storagebar.fixturepilot" + suffix] {
            #expect(!RoutinePair.matches(identifier: other, parent: name, keys: keys))
        }
        for key in ["StorageBarContainerTest", "StorageBarCacheBatches", "StorageBarCachePilot"] {
            #expect(!RoutinePair.matches(identifier: id, parent: name, keys: keys + [key]))
        }
    }

    @Test func onlyExactRegistrationAllowsPrivateRead() throws {
        defer { try? FileManager.default.removeItem(at: root) }
        try prepare()
        try permit.verify()
        let history = state.appending(component: "history")
        let claim = state.appending(component: "claim.used")
        let original = Data("preserve".utf8)
        try original.write(to: history)
        try original.write(to: claim)
        for altered in [
            registration.replacingOccurrences(of: "routine-read-only", with: "cache-pilot"),
            registration.replacingOccurrences(of: "routine-read-only", with: "cache-batches"),
            registration.replacingOccurrences(of: "a", with: "b"),
            registration + "offset=1\n"
        ] {
            try Data(altered.utf8).write(to: pin)
            #expect(throws: WorkerWire.Failure.unavailable) { try permit.verify() }
        }
        try Data(registration.utf8).write(to: pin)
        try permit.verify()
        #expect(try Data(contentsOf: history) == original)
        #expect(try Data(contentsOf: claim) == original)
    }

    @Test func redirectsAndUnexpectedContentsFailClosed() throws {
        defer { try? FileManager.default.removeItem(at: root) }
        try prepare()
        let files = FileManager.default
        let inventory = permit.inventory
        let sentinel = inventory.appending(component: ".hidden")
        try Data("untouched".utf8).write(to: sentinel)
        #expect(throws: WorkerWire.Failure.unavailable) { try permit.verify() }
        #expect(try Data(contentsOf: sentinel) == Data("untouched".utf8))
        let moved = root.appending(component: "Moved")
        try files.moveItem(at: inventory, to: moved)
        try files.createSymbolicLink(at: inventory, withDestinationURL: moved)
        #expect(throws: WorkerWire.Failure.unavailable) { try permit.verify() }
        try files.removeItem(at: inventory)
        try files.createDirectory(
            at: inventory, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        try permit.verify()
        try files.setAttributes([.posixPermissions: 0o755], ofItemAtPath: root.path)
        #expect(throws: WorkerWire.Failure.unavailable) { try permit.verify() }
    }

    private func prepare() throws {
        let files = FileManager.default
        for path in [root, state, permit.inventory] {
            try files.createDirectory(
                at: path, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        }
        try Data(registration.utf8).write(to: pin)
        try files.setAttributes([.posixPermissions: 0o600], ofItemAtPath: pin.path)
    }
}
