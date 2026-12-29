import Foundation

@testable import StorageBar

struct ImageFixture: Sendable {
    enum Scene: Sendable { case pair, sibling, referenced, empty }

    let binding = WorkerPair.Binding(
        run: "storagebar-" + UUID().uuidString.lowercased(),
        fingerprint: String(repeating: "f", count: 64), offset: 0, imageHistory: true)
    let base = "sha256:" + String(repeating: "a", count: 64)
    let sibling = "sha256:" + String(repeating: "b", count: 64)
    let layer = "sha256:" + String(repeating: "c", count: 64)
    let engine = "isolated"
    let container = String(repeating: "d", count: 64)
    var tags: [String] { [binding.run + ":alias", binding.run + ":base"] }
    var digests: [String] { ["busybox@" + base] }

    func report(
        _ scene: Scene = .pair, wall: Date = .now, offset: Int = 0,
        edit: (inout [String: Any]) -> Void = { _ in }
    ) throws -> Data {
        let milliseconds = Int64((wall.timeIntervalSince1970 * 1000).rounded(.down)) + Int64(offset)
        let observed = stamp(milliseconds)
        let since = stamp(milliseconds - 31 * 86_400_000)
        var rows: [[String: Any]] = []
        var history: [[String: Any]] = []
        if scene == .referenced {
            rows.append([
                "resource": "container", "action": "remove", "target": container,
                "containerName": "/" + binding.run + "-plain", "decision": "hold", "reasons": ["No opt-in"]
            ])
            history.append([
                "kind": "container", "id": container, "image": base, "state": "exited", "since": observed,
                "review": false
            ])
        }
        for id in [base, sibling] where scene != .empty && (id != base || scene != .sibling) {
            let held = scene == .referenced && id == base
            var row: [String: Any] = [
                "resource": "image", "action": held ? "review" : "remove", "target": id,
                "decision": held ? "hold" : "candidate", "estimatedBytes": NSNull(),
                "reasons": [held ? "Referenced by a container" : "Unreferenced"]
            ]
            if !held { row["imageIdentity"] = identity(id, since: since) }
            rows.append(row)
            history.append([
                "kind": "image", "id": id, "since": since, "review": !held,
                "state": held ? "referenced" : "unreferenced"
            ])
        }
        var value: [String: Any] = [
            "mode": "plan", "schemaVersion": 2, "observedAt": observed, "entries": rows, "issues": [],
            "reviewPolicy": ["liveCodex": true, "configFingerprint": String(repeating: "e", count: 64)],
            "dockerHistory": ["engineId": engine, "observedAt": observed, "objects": history],
            "activity": ["available": true], "disk": ["freeBytes": 1000],
            "fixtureFingerprint": binding.fingerprint, "fixtureOffset": offset
        ]
        edit(&value)
        return try JSONSerialization.data(withJSONObject: value)
    }

    // Emit the same integer milliseconds as the fixture worker, including the final tick before a day.
    private func stamp(_ milliseconds: Int64) -> String {
        let whole = Date(timeIntervalSince1970: Double(milliseconds / 1000)).ISO8601Format()
        return whole.dropLast() + String(format: ".%03lldZ", milliseconds % 1000)
    }

    private func identity(_ id: String, since: String) -> [String: Any] {
        [
            "engineId": engine, "run": binding.run, "fingerprint": binding.fingerprint,
            "tags": id == base ? tags : [binding.run + ":sibling"], "digests": id == base ? digests : [],
            "references": [], "layers": [layer], "since": since
        ]
    }
}
