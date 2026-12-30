import Foundation

extension String {
    // Match the scanner's exact path comparisons, including distinct Unicode spellings.
    var scanPathID: Data { Data(utf8) }
}

struct ScanScope: Equatable, Sendable {
    struct Project: Codable, Equatable, Sendable {
        let path: String
        var worktreeRoots: [String]
        let publishedRef: String?

        static func == (lhs: Self, rhs: Self) -> Bool {
            lhs.path.scanPathID == rhs.path.scanPathID && lhs.publishedRef == rhs.publishedRef
                && lhs.worktreeRoots.map(\.scanPathID) == rhs.worktreeRoots.map(\.scanPathID)
        }

        init(path: String, worktreeRoots: [String] = [], publishedRef: String? = nil) {
            self.path = path
            self.worktreeRoots = worktreeRoots
            self.publishedRef = publishedRef
        }
    }

    var repositories: [Project] = []
    var protectedPaths: [String] = []
    var orbStack = false

    static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.repositories == rhs.repositories && lhs.orbStack == rhs.orbStack
            && lhs.protectedPaths.map(\.scanPathID) == rhs.protectedPaths.map(\.scanPathID)
    }

    enum Selection: Equatable, Sendable {
        case repository
        case root(String)
        case protection

        var title: String {
            switch self {
            case .repository: "Add Repository…"
            case .root: "Add Worktree Folder…"
            case .protection: "Protect Folder…"
            }
        }
    }

    mutating func add(_ path: String, to selection: Selection, original: ScanScope? = nil) throws {
        guard Self.valid(path) else { throw ScopeError.invalidPath }
        switch selection {
        case .repository:
            guard !repositories.contains(where: { $0.path.scanPathID == path.scanPathID }) else {
                throw ScopeError.duplicate
            }
            guard !protectedPaths.contains(where: { Self.includes($0, path) }) else { throw ScopeError.overlap }
            let existing = original?.repositories.first { $0.path.scanPathID == path.scanPathID }
            repositories.append(Project(path: path, publishedRef: existing?.publishedRef))
        case .root(let project):
            guard let index = repositories.firstIndex(where: { $0.path.scanPathID == project.scanPathID }) else {
                throw ScopeError.stale
            }
            guard !repositories[index].worktreeRoots.contains(where: { $0.scanPathID == path.scanPathID }) else {
                throw ScopeError.duplicate
            }
            repositories[index].worktreeRoots.append(path)
        case .protection:
            guard !protectedPaths.contains(where: { $0.scanPathID == path.scanPathID }) else {
                throw ScopeError.duplicate
            }
            guard !repositories.contains(where: { Self.includes(path, $0.path) }) else { throw ScopeError.overlap }
            protectedPaths.append(path)
        }
    }

    static func includes(_ folder: String, _ path: String) -> Bool {
        folder == "/" || path.scanPathID == folder.scanPathID || path.utf8.starts(with: (folder + "/").utf8)
    }

    static func valid(_ path: String) -> Bool {
        guard path.hasPrefix("/"), !path.contains("\0") else { return false }
        return path == "/"
            || path.dropFirst().split(separator: "/", omittingEmptySubsequences: false)
                .allSatisfy { !$0.isEmpty && $0 != "." && $0 != ".." }
    }
}

enum ScopeError: LocalizedError {
    case builtIn, invalid, invalidPath, duplicate, overlap, repository, stale, busy, unsafe, write

    var errorDescription: String? {
        switch self {
        case .builtIn: "That repository is inside a permanently protected folder."
        case .invalid: "The scanner settings are invalid or unsupported. Check maintenance.json and reload."
        case .invalidPath: "Choose a specific folder below the disk or home folder."
        case .duplicate: "That folder is already on this list."
        case .overlap: "A protected folder would cover a repository. Remove the repository from scope first."
        case .repository: "Choose the top folder of a trusted Git repository with a .git directory."
        case .stale: "Settings changed elsewhere. Reload before editing again."
        case .busy: "The scanner is busy. Try saving again after it finishes."
        case .unsafe: "The scanner settings are missing, linked or not private. Check the scanner setup and reload."
        case .write: "Couldn’t verify the save. Reload to check the current settings."
        }
    }
}
