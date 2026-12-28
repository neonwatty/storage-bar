struct CleanupItem: Identifiable, Equatable, Codable, Sendable {
    enum Kind: String, CaseIterable, Codable, Sendable {
        case cache
        case worktree
        case container
        case image

        var title: String {
            switch self {
            case .cache: "Caches"
            case .worktree: "Worktrees"
            case .container: "Containers"
            case .image: "Images"
            }
        }

        func countLabel(_ count: Int) -> String {
            switch self {
            case .cache: count == 1 ? "1 cache" : "\(count) caches"
            case .worktree: count == 1 ? "1 worktree" : "\(count) worktrees"
            case .container: count == 1 ? "1 container" : "\(count) containers"
            case .image: count == 1 ? "1 image" : "\(count) images"
            }
        }
    }

    let id: String
    let name: String
    let location: String
    let kind: Kind
    var gigabytes: Double?
    var includes: Set<String> = []
}
