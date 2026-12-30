import Foundation
import Testing

@testable import StorageBar

struct WorktreeRuleTests {
    private let home = FileManager.default.temporaryDirectory.resolvingSymlinksInPath()
        .appending(component: UUID().uuidString)
    private let legacy = #"{"repositories":[{"path":"/Demo/Notes","worktreeRoots":["/Demo/Branches"]}]}"#

    @Test func existingFolderLimitsNeverOptInByAccident() throws {
        let document = try ScopeDocument(Data(legacy.utf8))
        var draft = document.scope
        let project = try #require(draft.repositories.first)
        #expect(project.worktreeMode == .folders)
        #expect(project.membership(of: "/Demo/Branches/A", protections: []) == .included)
        #expect(project.membership(of: "/Demo/Branches2/A", protections: []) == .outside)
        draft.orbStack.toggle()
        let edited = try document.changing(to: draft)
        let source = try #require(String(data: edited.source, encoding: .utf8))
        #expect(!source.contains("worktreeMode"))
        #expect(!source.contains("selectedWorktrees"))
        #expect(!source.contains("excludedWorktrees"))
    }

    @Test func newRepositoriesFollowRegistrationsWithoutSavingAgain() async throws {
        defer { try? FileManager.default.removeItem(at: home) }
        let store = ScopeStore(home: home, practice: true)
        let before = try await store.load()
        var draft = before.scope
        let repository = "/Demo/Calendar"
        try draft.add(repository, to: .repository)
        let index = try #require(draft.repositories.indices.last)
        #expect(draft.repositories[index].worktreeMode == .all)
        let first = try await store.discover(repository, simulateNew: false)
        let excluded = try #require(first.first)
        draft.repositories[index].setIncluded(false, tree: excluded)
        let saved = try await store.save(draft, replacing: before)

        let after = try await store.discover(repository, simulateNew: true)
        let newPath = try #require(after.last)
        #expect(after.count == first.count + 1)
        #expect(!first.contains(newPath))
        let reopened = try await ScopeStore(home: home, practice: true).load()
        #expect(saved.source == reopened.source)
        let project = reopened.scope.repositories[index]
        #expect(project.worktreeRoots.isEmpty)
        #expect(project.membership(of: newPath, protections: []) == .included)
        #expect(project.membership(of: newPath, protections: ["/Demo/New"]) == .protected)
        #expect(project.membership(of: excluded, protections: []) == .excluded)
        #expect(try await store.discover(repository, simulateNew: false) == first)
    }

    @Test func exactSelectionsAndExclusionsSurviveModeChangesAndSave() throws {
        let document = try ScopeDocument(Data(legacy.utf8))
        var draft = document.scope
        var project = try #require(draft.repositories.first)
        let first = "/Demo/Branches/Caf\u{00e9}"
        let second = "/Demo/Branches/Cafe\u{0301}"
        project.setIncluded(false, tree: first)
        project.worktreeMode = .all
        #expect(project.membership(of: first, protections: []) == .excluded)
        #expect(project.membership(of: second, protections: []) == .included)
        project.worktreeMode = .selected
        project.setIncluded(true, tree: second)
        draft.repositories = [project]
        let saved = try document.changing(to: draft)
        var result = try #require(saved.scope.repositories.first)
        #expect(result.worktreeMode == .selected)
        #expect(result.membership(of: first, protections: []) == .excluded)
        #expect(result.membership(of: second, protections: []) == .included)
        #expect(result.membership(of: second + "/nested", protections: []) == .unselected)
        result.setIncluded(true, tree: first)
        #expect(result.excludedWorktrees.isEmpty)
        result.setIncluded(false, tree: first)
        #expect(result.membership(of: first, protections: []) == .unselected)
        #expect(result.membership(of: second, protections: [second]) == .protected)
    }

    @Test func refusesNewRulesOnLegacyScannerAndRechecksBeforeSaving() async throws {
        defer { try? FileManager.default.removeItem(at: home) }
        let initial = try await ScopeStore(home: home, practice: true).load()
        let store = ScopeStore(home: home)
        let folder = home.appending(path: ".local/bin")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let launcher = folder.appending(component: "storage-maintenance")
        let manifest = folder.appending(component: "package.json")
        try #require(
            FileManager.default.createFile(
                atPath: launcher.path, contents: Data(), attributes: [.posixPermissions: 0o700]))
        let updated = Data(#"{"name":"storagebar-scanner","worktreeScopeVersion":1}"#.utf8)
        try updated.write(to: manifest)
        #expect(await store.supportsWorktreeRules())
        var draft = initial.scope
        draft.repositories[0].setIncluded(false, tree: "/Demo/Experiments/Notes")
        try Data(#"{"name":"storagebar-scanner"}"#.utf8).write(to: manifest)
        await #expect(throws: ScopeError.scannerUpdate) { try await store.save(draft, replacing: initial) }
        #expect(try await store.load().source == initial.source)
        try updated.write(to: manifest)
        let saved = try await store.save(draft, replacing: initial)
        #expect(saved.scope == draft)
    }

    @Test(arguments: [
        #""worktreeMode":null"#, #""worktreeMode":"everything""#, #""worktreeMode":false"#,
        #""selectedWorktrees":"all""#, #""excludedWorktrees":["relative"]"#, #""excludedWorktrees":null"#
    ])
    func malformedRulesAreRejected(_ field: String) {
        let data = Data(#"{"repositories":[{"path":"/Demo/Notes",\#(field)}]}"#.utf8)
        #expect(throws: ScopeError.invalid) { try ScopeDocument(data) }
    }
}
