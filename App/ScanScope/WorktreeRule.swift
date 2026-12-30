import Foundation

extension ScanScope {
    enum Mode: String, CaseIterable, Encodable, Sendable {
        case all, folders, selected

        var title: String {
            switch self {
            case .all: "All linked worktrees"
            case .folders: "Worktrees in selected folders"
            case .selected: "Individual worktrees"
            }
        }

        var hint: String {
            switch self {
            case .all: "New worktrees anywhere are included on the next scan unless excluded or protected."
            case .folders: "New worktrees inside these folders are included unless excluded or protected."
            case .selected: "Only checked paths are included. New paths start unchecked."
            }
        }
    }

    fileprivate enum Key: CodingKey {
        case path, publishedRef, worktreeRoots, worktreeMode, selectedWorktrees, excludedWorktrees
    }

    enum Membership { case included, excluded, protected, outside, unselected }

    struct Project: Encodable, Equatable, Sendable {
        let path: String
        var worktreeRoots: [String] = []
        let publishedRef: String?
        var worktreeMode: Mode
        var selectedWorktrees: [String] = []
        var excludedWorktrees: [String] = []

        static func == (lhs: Self, rhs: Self) -> Bool {
            lhs.path.scanPathID == rhs.path.scanPathID && lhs.publishedRef == rhs.publishedRef
                && lhs.worktreeMode == rhs.worktreeMode
                && lhs.worktreeRoots.map(\.scanPathID) == rhs.worktreeRoots.map(\.scanPathID)
                && lhs.selectedWorktrees.map(\.scanPathID) == rhs.selectedWorktrees.map(\.scanPathID)
                && lhs.excludedWorktrees.map(\.scanPathID) == rhs.excludedWorktrees.map(\.scanPathID)
        }

        var requiresWorktreeRules: Bool {
            worktreeMode != .folders || !selectedWorktrees.isEmpty || !excludedWorktrees.isEmpty
        }

        func encode(to encoder: any Encoder) throws {
            var fields = encoder.container(keyedBy: Key.self)
            try fields.encode(path, forKey: .path)
            try fields.encodeIfPresent(publishedRef, forKey: .publishedRef)
            try fields.encode(worktreeRoots, forKey: .worktreeRoots)
            // Omit extension keys on folder-only settings understood by older scanners.
            if requiresWorktreeRules {
                try fields.encode(worktreeMode, forKey: .worktreeMode)
                try fields.encode(selectedWorktrees, forKey: .selectedWorktrees)
                try fields.encode(excludedWorktrees, forKey: .excludedWorktrees)
            }
        }

        func membership(of tree: String, protections: [String]) -> Membership {
            if protections.contains(where: { ScanScope.includes($0, tree) }) { return .protected }
            if worktreeMode == .folders && !worktreeRoots.contains(where: { ScanScope.includes($0, tree) }) {
                return .outside
            }
            let key = tree.scanPathID
            if excludedWorktrees.contains(where: { $0.scanPathID == key }) { return .excluded }
            if worktreeMode == .selected && !selectedWorktrees.contains(where: { $0.scanPathID == key }) {
                return .unselected
            }
            return .included
        }

        mutating func setIncluded(_ include: Bool, tree: String) {
            let key = tree.scanPathID
            excludedWorktrees.removeAll { $0.scanPathID == key }
            if worktreeMode == .selected {
                selectedWorktrees.removeAll { $0.scanPathID == key }
                if include { selectedWorktrees.append(tree) }
            } else if !include {
                excludedWorktrees.append(tree)
            }
        }
    }
}
