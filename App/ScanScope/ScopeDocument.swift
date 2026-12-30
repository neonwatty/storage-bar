import Foundation

/// Keep the scanner's raw options separate from the editable inventory.
/// Legacy launchers don't understand a policyRevision. Rotate one only if already present.
struct ScopeDocument: Sendable {
    let source: Data
    let scope: ScanScope

    init(_ source: Data) throws {
        let object = try Self.object(source)
        guard let projects = object["repositories"] as? [[String: Any]] else { throw ScopeError.invalid }
        let repositories = try projects.map(Self.project)
        guard Set(repositories.map(\.path)).count == repositories.count else { throw ScopeError.invalid }
        let protections = try Self.paths(object["protectedPaths"] ?? [String]())
        let docker = object["orbStack"] ?? true
        guard let enabled = docker as? Bool, CFGetTypeID(docker as CFTypeRef) == CFBooleanGetTypeID() else {
            throw ScopeError.invalid
        }
        self.scope = ScanScope(repositories: repositories, protectedPaths: protections, orbStack: enabled)
        self.source = source
    }

    func changing(to draft: ScanScope) throws -> Self {
        if scope == draft { return self }
        var object = try Self.object(source)
        let data = try JSONEncoder().encode(draft.repositories)
        object["repositories"] = try JSONSerialization.jsonObject(with: data)
        object["protectedPaths"] = draft.protectedPaths
        object["orbStack"] = draft.orbStack
        if object["policyRevision"] != nil { object["policyRevision"] = "v1:" + UUID().uuidString.lowercased() }
        let result = try JSONSerialization.data(
            withJSONObject: object, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
        return try Self(result)
    }

    private static func object(_ data: Data) throws -> [String: Any] {
        guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw ScopeError.invalid
        }
        if let value = object["policyRevision"] {
            guard let id = value as? String,
                id.wholeMatch(of: /v1:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/) != nil,
                ["worktreeDays", "generatedDays", "stoppedDays", "protectedPaths"].allSatisfy({ object[$0] != nil })
            else { throw ScopeError.invalid }
        }
        return object
    }

    private static func project(_ object: [String: Any]) throws -> ScanScope.Project {
        guard Set(object.keys).isSubset(of: ["path", "publishedRef", "worktreeRoots"]),
            let path = object["path"] as? String, ScanScope.valid(path)
        else { throw ScopeError.invalid }
        let reference = object["publishedRef"] as? String
        if let value = object["publishedRef"], !(value is NSNull) {
            guard let reference, reference.wholeMatch(of: /refs\/remotes\/[A-Za-z0-9._\/-]+/) != nil,
                !reference.contains(".."), !reference.hasSuffix("/HEAD")
            else { throw ScopeError.invalid }
        }
        let roots = try paths(object["worktreeRoots"] ?? [path])
        return ScanScope.Project(path: path, worktreeRoots: roots, publishedRef: reference)
    }

    private static func paths(_ value: Any) throws -> [String] {
        guard let paths = value as? [String], paths.allSatisfy(ScanScope.valid), Set(paths).count == paths.count else {
            throw ScopeError.invalid
        }
        return paths
    }
}
