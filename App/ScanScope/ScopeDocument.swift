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
        guard Set(repositories.map(\.path.scanPathID)).count == repositories.count else { throw ScopeError.invalid }
        let protections = try Self.paths(object["protectedPaths"] is NSNull ? [] : object["protectedPaths"] ?? [])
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
        try verifyOptions(object)
        if let value = object["policyRevision"] {
            guard let id = value as? String,
                id.wholeMatch(of: /v1:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/) != nil,
                ["worktreeDays", "generatedDays", "stoppedDays", "protectedPaths"].allSatisfy({
                    object[$0] != nil && !(object[$0] is NSNull)
                })
            else { throw ScopeError.invalid }
        }
        return object
    }

    // Validate the untouched fields as well. A successful save must still load in the standard scanner.
    private static func verifyOptions(_ options: [String: Any]) throws {
        let known = [
            "repositories", "protectedPaths", "orbStack", "policyRevision", "codexWorktreeRoots",
            "generatedDays", "worktreeDays", "stoppedDays", "warnFreeGB", "criticalFreeGB", "diskPath", "activityFile"
        ]
        guard Set(options.keys).isSubset(of: known) else { throw ScopeError.invalid }
        if let roots = options["codexWorktreeRoots"], !(roots is NSNull) { _ = try paths(roots) }
        if let disk = options["diskPath"], !(disk is NSNull) { _ = try absolute(disk) }
        if let activity = options["activityFile"] { _ = try absolute(activity) }

        let maxSafeInteger = 9_007_199_254_740_991
        func number(_ key: String, default fallback: Int) throws -> Int {
            guard let raw = options[key] else { return fallback }
            guard let value = raw as? Int, CFGetTypeID(raw as CFTypeRef) != CFBooleanGetTypeID(),
                (1...maxSafeInteger).contains(value)
            else { throw ScopeError.invalid }
            return value
        }
        let generated = try number("generatedDays", default: 7)
        let worktrees = try number("worktreeDays", default: 30)
        let stopped = try number("stoppedDays", default: 7)
        let warning = try number("warnFreeGB", default: 500)
        let critical = try number("criticalFreeGB", default: 250)
        guard generated >= 7, worktrees >= generated, warning > critical,
            options["policyRevision"] == nil || max(generated, worktrees, stopped) <= maxSafeInteger / 86_400_000
        else { throw ScopeError.invalid }
    }

    private static func project(_ object: [String: Any]) throws -> ScanScope.Project {
        let keys = ["path", "publishedRef", "worktreeRoots", "worktreeMode", "selectedWorktrees", "excludedWorktrees"]
        guard Set(object.keys).isSubset(of: keys),
            let name = (object["worktreeMode"] ?? "folders") as? String,
            let mode = ScanScope.Mode(rawValue: name),
            let raw = object["path"]
        else { throw ScopeError.invalid }
        let path = try absolute(raw)
        let reference = object["publishedRef"] as? String
        if let value = object["publishedRef"], !(value is NSNull) {
            guard let reference, reference.wholeMatch(of: /refs\/remotes\/[A-Za-z0-9._\/-]+/) != nil,
                !reference.contains(".."), !reference.hasSuffix("/HEAD")
            else { throw ScopeError.invalid }
        }
        let roots = try paths(object["worktreeRoots"] ?? [path])
        return try ScanScope.Project(
            path: path, worktreeRoots: roots, publishedRef: reference, worktreeMode: mode,
            selectedWorktrees: paths(object["selectedWorktrees"] ?? []),
            excludedWorktrees: paths(object["excludedWorktrees"] ?? []))
    }

    private static func absolute(_ value: Any) throws -> String {
        guard let raw = value as? String, raw.hasPrefix("/"), !raw.contains("\0") else { throw ScopeError.invalid }
        let parts = raw.split(separator: "/").filter { $0 != "." }
        guard !parts.contains("..") else { throw ScopeError.invalid }
        return "/" + parts.joined(separator: "/")
    }

    private static func paths(_ value: Any) throws -> [String] {
        guard let values = value as? [String] else { throw ScopeError.invalid }
        var seen = Set<Data>()
        return try values.map { try absolute($0) }.filter { seen.insert($0.scanPathID).inserted }
    }
}
