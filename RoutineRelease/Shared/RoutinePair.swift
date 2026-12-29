import Foundation

/// No registration or report can select a service, executable, script or destination.
struct RoutinePair: Equatable, Sendable {
    let service: String
    let hostRequirement: String
    let workerRequirement: String
    let executable: URL
    let script: URL
    let registration: String

    static func matches(identifier: String, parent: String, keys: [String]) -> Bool {
        guard let match = identifier.wholeMatch(of: /me\.neonwatty\.storagebar\.routine([a-f0-9]{32})/),
            parent == "StorageBarRoutine." + match.1,
            keys.filter({ $0.hasPrefix("StorageBar") }) == ["StorageBarRoutine"]
        else { return false }
        return true
    }

    // Foundation shortens these system paths. Node permissions require their physical spelling.
    static func physical(_ url: URL) -> URL {
        let path = url.path
        guard path.hasPrefix("/tmp/") || path.hasPrefix("/var/") else { return url }
        return URL(fileURLWithPath: "/private" + path, isDirectory: url.hasDirectoryPath)
    }

    static func resolve(host: URL) throws -> Self {
        guard host.lastPathComponent == "StorageBar.app", let app = Bundle(url: host),
            let id = app.bundleIdentifier, let info = app.infoDictionary,
            matches(identifier: id, parent: host.deletingLastPathComponent().lastPathComponent, keys: Array(info.keys)),
            info["StorageBarRoutine"] as? String == "read-only-v1"
        else { throw WorkerWire.Failure.unavailable }

        let service = id + ".routineworker"
        let worker = host.appending(path: "Contents/XPCServices/StorageBarRoutineWorker.xpc")
        let node = worker.appending(path: "Contents/Helpers/node")
        let script = worker.appending(path: "Contents/Resources/Scanner/routine-scan.js")
        guard
            [host, worker, node, script].allSatisfy({
                physical($0.resolvingSymlinksInPath()).path == physical($0).path
            }),
            FileManager.default.isExecutableFile(atPath: node.path),
            FileManager.default.isReadableFile(atPath: script.path)
        else { throw WorkerWire.Failure.unavailable }
        let hostHash = try WorkerSignature.digest(at: host, identifier: id)
        let workerHash = try WorkerSignature.digest(at: worker, identifier: service)
        let nodeHash = try WorkerSignature.digest(at: node, identifier: "node")
        let hashes = [hostHash, workerHash, nodeHash].map(WorkerSignature.hex).joined(separator: " ")
        return try Self(
            service: service, hostRequirement: WorkerSignature.requirement(digest: hostHash),
            workerRequirement: WorkerSignature.requirement(digest: workerHash), executable: node,
            script: physical(script), registration: "storagebar-routine-read-only-v1 \(hashes)\n")
    }
}
