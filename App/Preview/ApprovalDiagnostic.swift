import Foundation
import OSLog

struct ApprovalDiagnostic: Equatable, Sendable {
    enum Event: String, Sendable {
        case created, consumed, rejected
    }

    enum Reason: String, Error, Sendable {
        case duplicate
        case sessionChanged = "session-changed"
        case selectionChanged = "selection-changed"
        case policyChanged = "policy-changed"
        case reportChanged = "report-changed"
        case incomplete, stale
        case invalidTarget = "invalid-target"
        case journalUnavailable = "journal-unavailable"
        case empty
    }

    private static let logger = Logger(subsystem: "me.neonwatty.storagebar", category: "Approval")

    let id: UUID
    let event: Event
    let reason: Reason?

    var message: String {
        "approval=\(id.uuidString.lowercased()) event=\(event.rawValue) reason=\(reason?.rawValue ?? "-")"
    }

    static func record(_ entry: Self) {
        logger.notice("\(entry.message, privacy: .public)")
    }
}
