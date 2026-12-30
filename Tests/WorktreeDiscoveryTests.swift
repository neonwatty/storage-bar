import Foundation
import Testing

@testable import StorageBar

struct WorktreeDiscoveryTests {
    private let repository = "/Demo/Notes"

    private func record(_ path: String, extra: String = "") -> String {
        let head = String(repeating: "a", count: 40)
        let branch = path == repository ? "branch refs/heads/main" : "detached"
        return "worktree \(path)\0HEAD \(head)\0\(branch)\0\(extra)\0"
    }

    @Test func discoverySkipsPrimaryAndIncludesRegistrationsWithGuards() throws {
        let primary = record(repository)
        #expect(try WorktreeDiscovery.parse(Data(primary.utf8), repository: repository).isEmpty)
        let first = "/Demo/Branches/Release candidate\n1 "
        let second = "/Demo/Caf\u{00e9}"
        let third = "/Demo/Cafe\u{0301}"
        let listing =
            primary + record(first, extra: "locked for\nreview\0") + record(second)
            + record(third, extra: "prunable gitdir not found\0")
        let paths = try WorktreeDiscovery.parse(Data(listing.utf8), repository: repository)
        #expect(paths.map { Data($0.utf8) } == [first, second, third].map { Data($0.utf8) })
    }

    @Test func rejectsPartialResultsAndUnexpectedPrimary() {
        let primary = record(repository)
        let linked = record("/Demo/Branches/One")
        for listing in [
            "", record("/Demo/Other") + linked, primary + primary, primary + linked + linked,
            primary + "worktree /Demo/Branches/Two\0\0", primary + record("relative"),
            primary + record("/Demo/../Other"), primary + String(linked.dropLast()),
            primary + linked.replacingOccurrences(of: "HEAD ", with: "HEAD x")
        ] {
            #expect(throws: WorktreeDiscovery.Failure.unavailable) {
                try WorktreeDiscovery.parse(Data(listing.utf8), repository: repository)
            }
        }
        let invalid = Data((primary + "worktree /Demo/").utf8) + Data([0xff, 0, 0])
        #expect(throws: WorktreeDiscovery.Failure.unavailable) {
            try WorktreeDiscovery.parse(invalid, repository: repository)
        }
    }

    @Test func rejectsLinkedRepositoryMarkerBeforeInvokingGit() throws {
        let manager = FileManager.default
        let folder = manager.temporaryDirectory.resolvingSymlinksInPath().appending(component: UUID().uuidString)
        try manager.createDirectory(at: folder, withIntermediateDirectories: false)
        defer { try? manager.removeItem(at: folder) }
        try manager.createSymbolicLink(at: folder.appending(component: ".git"), withDestinationURL: folder)
        #expect(throws: WorktreeDiscovery.Failure.unavailable) {
            try WorktreeDiscovery.paths(in: folder.path)
        }
    }
}
