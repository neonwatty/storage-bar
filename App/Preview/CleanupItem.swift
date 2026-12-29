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

    static func visibleScope(_ items: [Self], cachesOnly: Set<ID>) -> [Self] {
        let parents = items.filter { !cachesOnly.contains($0.id) }
        let covered = parents.reduce(into: Set<ID>()) { $0.formUnion($1.includes) }
        return parents.filter { !covered.contains($0.id) }
    }

    var coveredOutputs: [String] {
        let prefix = "generated-output:remove:"
        return includes.compactMap { id in
            id.hasPrefix(prefix) ? String(id.dropFirst(prefix.count)) : nil
        }.sorted { $0.utf8.lexicographicallyPrecedes($1.utf8) }
    }

    // Sample rows have arbitrary IDs. Only the scanner journal binds an exact Docker target.
    var containerID: String? {
        guard kind == .container, let match = id.wholeMatch(of: /container:remove:([a-f0-9]{64})/) else {
            return nil
        }
        return String(match.1)
    }

    struct ImageReferences: Codable, Equatable, Sendable {
        let tags: [String]
        let digests: [String]
    }

    var imageID: String? {
        guard kind == .image, let match = id.wholeMatch(of: /image:(?:remove|review):(sha256:[a-f0-9]{64})/) else {
            return nil
        }
        return String(match.1)
    }

    static func estimate(_ gigabytes: Double) -> String {
        let bytes = gigabytes * 1_000_000_000
        if bytes > 0, bytes < 100_000_000 {
            return Int64(bytes.rounded()).formatted(.byteCount(style: .file))
        }
        return "\(gigabytes.formatted(.number.precision(.fractionLength(1)))) GB"
    }

    let id: String
    let name: String
    let location: String
    let kind: Kind
    var gigabytes: Double?
    var includes: Set<String> = []
    var imageReferences: ImageReferences?
}
