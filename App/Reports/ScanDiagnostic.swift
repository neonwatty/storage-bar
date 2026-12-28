import Foundation
import OSLog

struct ScanDiagnostic: Decodable, Sendable {
    enum Event: String, Decodable, Sendable {
        case requested, waiting, acquired, finished, published, failed
    }

    enum Outcome: String, Decodable, Sendable {
        case complete, incomplete
        case alreadyWritten = "already-written"
        case lockUnavailable = "lock-unavailable"
        case inventoryUnavailable = "inventory-unavailable"
        case publicationFailed = "publication-failed"
        case interrupted
    }

    enum ScanType: String, Decodable, Sendable {
        case manual, scheduled
    }

    private static let prefix = Data("storagebar-scan ".utf8)
    private static let logger = Logger(subsystem: "me.neonwatty.storagebar", category: "Scan")

    let runId: UUID
    let scanType: ScanType
    let event: Event
    let waitMs: Int?
    let scanMs: Int?
    let outcome: Outcome?

    static func record(_ entry: Self) {
        let wait = entry.waitMs.map(String.init) ?? "-"
        let scan = entry.scanMs.map(String.init) ?? "-"
        let outcome = entry.outcome?.rawValue ?? "-"
        let message = [
            "run=\(entry.runId.uuidString.lowercased())", "type=\(entry.scanType.rawValue)",
            "event=\(entry.event.rawValue)", "outcome=\(outcome)",
            "waitMs=\(wait)", "scanMs=\(scan)"
        ].joined(separator: " ")
        logger.notice("\(message, privacy: .public)")
    }

    static func manual(_ runID: UUID, event: Event, outcome: Outcome) {
        record(Self(runId: runID, scanType: .manual, event: event, waitMs: nil, scanMs: nil, outcome: outcome))
    }

    static func drain(_ stream: FileHandle, receive: (Self) -> Void) {
        let maxLine = 1_024
        let decoder = JSONDecoder()
        var line = Data()
        var overflow = false
        while true {
            let chunk = stream.availableData
            if chunk.isEmpty { return }
            for byte in chunk {
                if byte == 0x0a {
                    if !overflow, let entry = decode(line, using: decoder) {
                        receive(entry)
                    }
                    line.removeAll(keepingCapacity: true)
                    overflow = false
                } else if line.count < maxLine {
                    line.append(byte)
                } else {
                    overflow = true
                }
            }
        }
    }
    private static func decode(_ line: Data, using decoder: JSONDecoder) -> Self? {
        guard line.starts(with: prefix) else { return nil }
        return try? decoder.decode(Self.self, from: line.dropFirst(prefix.count))
    }

}
