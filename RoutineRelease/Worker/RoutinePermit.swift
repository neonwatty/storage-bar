import Darwin
import Foundation

struct RoutinePermit: Sendable {
    let root: URL
    let registration: String

    init(host: URL, registration: String) {
        root = RoutinePair.physical(host.deletingLastPathComponent())
        self.registration = registration
    }

    var inventory: URL { root.appending(path: "Inventory", directoryHint: .isDirectory) }

    func verify() throws {
        let state = root.appending(path: "RoutineState", directoryHint: .isDirectory)
        let format = /storagebar-routine-read-only-v1( [a-f0-9]{40}){3}\n/
        guard registration.wholeMatch(of: format) != nil,
            try privateDirectory(root), try privateDirectory(inventory),
            try FileManager.default.contentsOfDirectory(atPath: inventory.path).isEmpty
        else { throw WorkerWire.Failure.unavailable }
        let descriptor = try RegisteredDirectory.verified(state, pin: "routine.pin", registration: registration)
        close(descriptor)
    }

    private func privateDirectory(_ url: URL) throws -> Bool {
        guard let real = realpath(url.path, nil) else { throw WorkerWire.Failure.unavailable }
        defer { free(real) }
        var info = stat()
        return String(cString: real) == url.path && lstat(real, &info) == 0
            && info.st_mode & S_IFMT == S_IFDIR && info.st_uid == geteuid() && info.st_mode & 0o7777 == 0o700
    }
}
