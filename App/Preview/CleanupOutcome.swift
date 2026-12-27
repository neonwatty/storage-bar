struct CleanupOutcome: Identifiable, Equatable {
    enum Status: Equatable {
        case removed
        case held(String)
        case alreadyRemoved

        var title: String {
            switch self {
            case .removed: "Removed"
            case .held: "Held"
            case .alreadyRemoved: "Already removed"
            }
        }
    }

    let item: CleanupItem
    let status: Status

    var id: CleanupItem.ID { item.id }
}
