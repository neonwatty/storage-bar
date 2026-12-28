import Foundation

/// A persistent inventory of the two empty directories we created. A scan never
/// adopts a replacement or recreates an absent target from a previous run.
struct FixtureWorkspace: Codable, Sendable {
    let id: UUID
    let identities: [FixtureCache: FixtureIdentity]

    static func open(base: URL, source: SamplePlan, canCreate: Bool) throws -> Self {
        let manifest = base.appending(path: "Workspace.json")
        do {
            let data = try Data(contentsOf: manifest)
            return try JSONDecoder().decode(Self.self, from: data)
        } catch CocoaError.fileReadNoSuchFile where canCreate {
            let disk = FixtureDisk(base: base, workspace: UUID())
            let now = Date.now
            var identities: [FixtureCache: FixtureIdentity] = [:]
            for cache in FixtureCache.allCases {
                let target = try template(cache, in: source)
                let activity = now.addingTimeInterval(-Double(target.idleDays) * 86_400)
                identities[cache] = try disk.prepare(cache, lastActivity: activity)
            }
            let workspace = Self(id: disk.workspace, identities: identities)
            try JSONEncoder().encode(workspace).write(to: manifest, options: .withoutOverwriting)
            return workspace
        }
    }

    private static func template(_ cache: FixtureCache, in source: SamplePlan) throws -> SamplePlan.Target {
        guard let target = source.candidates.first(where: { $0.item.id == cache.rawValue }),
            target.item.kind == .cache, target.action == "remove", target.item.name == cache.name,
            target.target == target.proof["root"].map({ $0 + "/" + cache.name })
        else { throw ApprovalDiagnostic.Reason.invalidTarget }
        return target
    }

    func scan(_ source: SamplePlan, base: URL, now: Date = .now) throws -> SamplePlan {
        let disk = FixtureDisk(base: base, workspace: id)
        var candidates = [SamplePlan.Target]()
        var held = [CleanupOutcome]()
        for cache in FixtureCache.allCases {
            var target = try Self.template(cache, in: source)
            guard let expected = identities[cache] else { throw ApprovalDiagnostic.Reason.invalidTarget }
            do {
                guard let fresh = try disk.inspect(cache, matching: expected) else { continue }
                guard fresh == expected else { throw ApprovalDiagnostic.Reason.invalidTarget }
                target.idleDays = SampleRules.elapsedDays(since: fresh.lastActivity, at: now)
                candidates.append(target)
            } catch {
                held.append(CleanupOutcome(item: target.item, status: .held("Fixture changed or unavailable")))
            }
        }
        return SamplePlan(disposable: source, candidates: candidates, held: held)
    }

    func batch(_ approval: SampleApproval, base: URL) throws -> FixtureBatch {
        let attempts = try approval.targets.map { target in
            guard let cache = FixtureCache(rawValue: target.item.id),
                let identity = identities[cache], try Self.template(cache, in: approval.plan) == target
            else { throw ApprovalDiagnostic.Reason.invalidTarget }
            return FixtureAttempt(cache: cache, target: target, identity: identity)
        }
        return FixtureBatch(
            id: approval.id, date: .now, workspace: id, observationID: approval.plan.report.observationID,
            scannedAt: approval.scannedAt, fingerprint: approval.plan.fingerprint, rules: approval.rules,
            before: FixtureSpace.measure(at: base), attempts: attempts)
    }
}
