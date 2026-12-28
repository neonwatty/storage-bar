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
}
