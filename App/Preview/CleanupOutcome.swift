struct CleanupOutcome: Identifiable, Equatable {
    enum Status: Equatable, Codable, Sendable {
        case removed
        case held(String)
        case alreadyRemoved
        case failed(String)
        case notRun(String)
        case unverified(String)

        var title: String {
            switch self {
            case .removed: "Removed"
            case .held: "Held"
            case .alreadyRemoved: "Already gone"
            case .failed: "Failed"
            case .notRun: "Not run"
            case .unverified: "Unverified"
            }
        }

        var detail: String? {
            switch self {
            case .held(let reason), .failed(let reason), .notRun(let reason), .unverified(let reason): reason
            default: nil
            }
        }
    }

    let item: CleanupItem
    let status: Status

    var id: CleanupItem.ID { item.id }

    // Folder journal IDs include the action and the full scanner path, which can itself contain colons.
    var cachePath: String? {
        guard
            (item.kind == .cache && id.hasPrefix("generated-output:"))
                || (item.kind == .worktree && id.hasPrefix("worktree:"))
        else { return nil }
        let fields = id.split(separator: ":", maxSplits: 2, omittingEmptySubsequences: false)
        guard fields.count == 3, fields[2].hasPrefix("/") else { return nil }
        return String(fields[2])
    }
}
