import Darwin
import Foundation
import Testing

@testable import StorageBar

struct ScanScopeTests {
    private let home = FileManager.default.temporaryDirectory.resolvingSymlinksInPath()
        .appending(component: UUID().uuidString)
    private var file: URL { home.appending(path: ".config/engineering-managers/maintenance.json") }

    private func fixture() async throws -> ScopeDocument {
        try await ScopeStore(home: home, practice: true).load()
    }

    private func removeFixture() { try? FileManager.default.removeItem(at: home) }

    @Test func manualEditsPreserveScannerOptionsAndLegacyDefaults() throws {
        let settings = """
            {"repositories":[{"path":"/Demo/Notes","publishedRef":"refs/remotes/origin/main"}],
             "diskPath":"/Demo","worktreeDays":14,"codexWorktreeRoots":["/Demo/Managed"],"warnFreeGB":600}
            """
        let current = try ScopeDocument(Data(settings.utf8))
        var draft = current.scope
        #expect(draft.orbStack)
        #expect(draft.repositories.first?.worktreeRoots == ["/Demo/Notes"])
        try draft.add("/Demo/Branches", to: .root("/Demo/Notes"))
        try draft.add("/Demo/Calendar", to: .repository)
        try draft.add("/Demo/Experiments", to: .protection)
        draft.orbStack = false
        let updated = try current.changing(to: draft)
        let fields = try #require(JSONSerialization.jsonObject(with: updated.source) as? [String: Any])
        #expect(fields["policyRevision"] == nil)
        #expect(fields["worktreeDays"] as? Int == 14)
        #expect(fields["warnFreeGB"] as? Int == 600)
        #expect(fields["codexWorktreeRoots"] as? [String] == ["/Demo/Managed"])
        #expect(fields["diskPath"] as? String == "/Demo")
        #expect(updated.scope == draft)
        #expect(updated.scope.repositories.first?.publishedRef == "refs/remotes/origin/main")
        #expect(updated.scope.repositories.last?.worktreeRoots == [])
    }

    @Test func savedPolicyDoesNotReviveWhenRestoringScope() throws {
        let settings = """
            {"repositories":[],"generatedDays":7,"stoppedDays":7,"worktreeDays":7,"protectedPaths":[],
             "policyRevision":"v1:aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa"}
            """
        let current = try ScopeDocument(Data(settings.utf8))
        let changed = try current.changing(to: ScanScope())
        let restored = try changed.changing(to: current.scope)
        func revision(_ document: ScopeDocument) throws -> String {
            let fields = try #require(JSONSerialization.jsonObject(with: document.source) as? [String: Any])
            return try #require(fields["policyRevision"] as? String)
        }
        #expect(try Set([current, changed, restored].map(revision)).count == 3)
        #expect(restored.scope == current.scope)
    }

    @Test(arguments: [
        "{}", "bad", #"{"repositories":[],"orbStack":0}"#, #"{"repositories":[],"orbStack":"false"}"#,
        #"{"repositories":[{"path":"/repo","extra":true}]}"#, #"{"repositories":[{"path":"repo"}]}"#,
        #"{"repositories":[{"path":"/repo","worktreeRoots":["/repo/../root"]}]}"#,
        #"{"repositories":[],"protectedPaths":false}"#, #"{"repositories":[],"policyRevision":"v2"}"#
    ])
    func refusesMalformedScope(_ input: String) {
        #expect(throws: ScopeError.invalid) { try ScopeDocument(Data(input.utf8)) }
    }

    @Test func restoringProjectInSameDraftPreservesPublicationRule() throws {
        let source = """
            {"repositories":[{"path":"/Demo/Notes","worktreeRoots":["/Demo/Branches"],
             "publishedRef":"refs/remotes/origin/main"}]}
            """
        let current = try ScopeDocument(Data(source.utf8))
        var draft = current.scope
        draft.repositories.removeAll()
        try draft.add("/Demo/Notes", to: .repository, original: current.scope)
        try draft.add("/Demo/Branches", to: .root("/Demo/Notes"))
        #expect(draft == current.scope)
        draft.orbStack = false
        let saved = try current.changing(to: draft)
        #expect(saved.scope.repositories.first?.publishedRef == "refs/remotes/origin/main")
    }

    @Test func distinctUnicodeSpellingsRetainBothProtectionsAndRoots() throws {
        let first = "/Demo/Caf\u{00e9}"
        let second = "/Demo/Cafe\u{0301}"
        let source = """
            {"repositories":[{"path":"/Demo/Notes","worktreeRoots":["\(first)","\(second)"]}],
             "protectedPaths":["\(first)","\(second)"]}
            """
        let current = try ScopeDocument(Data(source.utf8))
        var draft = current.scope
        draft.orbStack.toggle()
        let result = try current.changing(to: draft)
        let data = try #require(JSONSerialization.jsonObject(with: result.source) as? [String: Any])
        let protections = try #require(data["protectedPaths"] as? [String])
        let paths = [Data(first.utf8), Data(second.utf8)]
        #expect(protections.map { Data($0.utf8) } == paths)
        #expect(result.scope.repositories.first?.worktreeRoots.map { Data($0.utf8) } == paths)
        #expect(!ScanScope.includes(first, second + "/branch"))
        var alternate = ScanScope(protectedPaths: [first])
        #expect(alternate != ScanScope(protectedPaths: [second]))
        try alternate.add(second, to: .protection)
        #expect(alternate.protectedPaths.count == 2)
    }

    @Test func acceptsScannerFolderSpellings() throws {
        let source = """
            {"repositories":[{"path":"/Demo/Notes/","worktreeRoots":["/Demo//Branches/","/Demo/Branches"]}],
             "protectedPaths":["/Demo/Release/","/Demo/Release"]}
            """
        let current = try ScopeDocument(Data(source.utf8))
        #expect(current.scope.protectedPaths == ["/Demo/Release"])
        #expect(current.scope.repositories.first?.path == "/Demo/Notes")
        #expect(current.scope.repositories.first?.worktreeRoots == ["/Demo/Branches"])
        var draft = current.scope
        draft.orbStack = false
        #expect(try current.changing(to: draft).scope == draft)
    }

    @Test(arguments: ["null", "false", "0", "1.5", "9007199254740991"])
    func malformedPolicyIsNeverReplaced(_ value: String) async throws {
        defer { removeFixture() }
        _ = try await fixture()
        let input = """
            {"repositories":[],"generatedDays":7,"worktreeDays":7,"protectedPaths":[],"stoppedDays":\(value),
             "policyRevision":"v1:aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa"}
            """
        let data = Data(input.utf8)
        try data.write(to: file)
        let store = ScopeStore(home: home)
        await #expect(throws: ScopeError.invalid) { try await store.load() }
        #expect(try Data(contentsOf: file) == data)
    }

    @Test func duplicateFoldersAndRepositoryProtectionsAreRejected() throws {
        var draft = ScanScope()
        try draft.add("/Work/Notes", to: .repository)
        try draft.add("/Work/Branches", to: .root("/Work/Notes"))
        try draft.add("/Worker", to: .protection)
        #expect(throws: ScopeError.duplicate) { try draft.add("/Work/Notes", to: .repository) }
        #expect(throws: ScopeError.duplicate) { try draft.add("/Work/Branches", to: .root("/Work/Notes")) }
        #expect(throws: ScopeError.overlap) { try draft.add("/Work", to: .protection) }
        #expect(throws: ScopeError.overlap) { try draft.add("/Worker/Reader", to: .repository) }
        #expect(draft.protectedPaths == ["/Worker"])
    }

    @Test func draftIsPrivateUntilSaveAndStaleDraftCannotOverwrite() async throws {
        defer { removeFixture() }
        let snapshot = try await fixture()
        let store = ScopeStore(home: home)
        let second = try await store.load()
        var draft = snapshot.scope
        draft.repositories.removeAll()
        draft.protectedPaths.removeAll()
        draft.orbStack = false
        #expect(try Data(contentsOf: file) == snapshot.source)
        let saved = try await store.save(draft, replacing: snapshot)
        #expect(try await ScopeStore(home: home, practice: true).load().scope == ScanScope())
        await #expect(throws: ScopeError.stale) { try await store.save(snapshot.scope, replacing: second) }
        #expect(try Data(contentsOf: file) == saved.source)
        let attributes = try FileManager.default.attributesOfItem(atPath: file.path)
        #expect(attributes[.posixPermissions] as? Int == 0o600)
    }

    @Test func inventoryLockBlocksWrite() async throws {
        defer { removeFixture() }
        let snapshot = try await fixture()
        let path = home.appending(path: ".local/state/storagebar/inventory.lock").path
        let descriptor = open(path, O_CREAT | O_RDWR, 0o600)
        try #require(descriptor >= 0)
        defer { close(descriptor) }
        try #require(flock(descriptor, LOCK_EX | LOCK_NB) == 0)
        let store = ScopeStore(home: home)
        await #expect(throws: ScopeError.busy) { try await store.save(ScanScope(), replacing: snapshot) }
        #expect(try Data(contentsOf: file) == snapshot.source)
    }

    @Test func refusesLinkedOrPublicConfiguration() async throws {
        defer { removeFixture() }
        let snapshot = try await fixture()
        let store = ScopeStore(home: home)
        let other = home.appending(component: "original")
        try FileManager.default.moveItem(at: file, to: other)
        try FileManager.default.createSymbolicLink(at: file, withDestinationURL: other)
        await #expect(throws: ScopeError.unsafe) { try await store.save(ScanScope(), replacing: snapshot) }
        try FileManager.default.removeItem(at: file)
        try FileManager.default.linkItem(at: other, to: file)
        await #expect(throws: ScopeError.unsafe) { try await store.load() }
        try FileManager.default.removeItem(at: other)
        try FileManager.default.setAttributes([.posixPermissions: 0o644], ofItemAtPath: file.path)
        await #expect(throws: ScopeError.unsafe) { try await store.load() }
        #expect(try Data(contentsOf: file) == snapshot.source)
    }

    @Test func pickerRequiresSpecificFolderAndRepositoryMarker() async throws {
        defer { removeFixture() }
        _ = try await fixture()
        let store = ScopeStore(home: home)
        let project = home.appending(component: "Notes")
        try FileManager.default.createDirectory(at: project, withIntermediateDirectories: false)
        await #expect(throws: ScopeError.invalidPath) { try await store.selectedPath(home, for: .protection) }
        await #expect(throws: ScopeError.repository) { try await store.selectedPath(project, for: .repository) }
        let protected = home.appending(path: ".android/avd/Notes")
        try FileManager.default.createDirectory(
            at: protected.appending(component: ".git"),
            withIntermediateDirectories: true)
        await #expect(throws: ScopeError.builtIn) { try await store.selectedPath(protected, for: .repository) }
        let marker = project.appending(component: ".git")
        try FileManager.default.createDirectory(at: marker, withIntermediateDirectories: false)
        #expect(try await store.selectedPath(project, for: .repository) == project.path)
    }
}
