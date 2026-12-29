import Foundation

struct CacheEvidence: Decodable {
    struct Row: Decodable {
        let containerIdentity: [String: String]?
        let containerName: String?
        let finishedAt: String?
        let worktreeIdentity: [String: String]?
        let approval: [String: String]?
        let lastActivityAt: String?
        let activityKind: String?
    }

    struct Engine: Decodable {
        let engineId: String
        let observedAt: String
    }

    let worktreeRehearsal: Bool?
    let entries: [Row]
    let reviewPolicy: SamplePlanMetadata.Policy
    let dockerHistory: Engine
    let observedAt: String
}

/// A report can never opt a worker into another type of cleanup.
extension SamplePlan {
    init(
        cacheReport data: Data, now: Date, worktrees: Bool = false, containers: Bool = false,
        imageBinding: WorkerPair.Binding? = nil
    ) throws {
        let report = try DailyStorageReport.decode(data)
        let evidence = try JSONDecoder().decode(CacheEvidence.self, from: data)
        let policy = evidence.reviewPolicy
        guard !(containers && worktrees), worktrees == (evidence.worktreeRehearsal == true),
            report.complete, report.isFresh(at: now),
            policy.liveCodex,
            policy.configFingerprint.wholeMatch(of: /[a-f0-9]{64}/) != nil,
            !evidence.dockerHistory.engineId.isEmpty, evidence.dockerHistory.observedAt == evidence.observedAt,
            Set(report.entries.map(\.target)).count == report.entries.count
        else { throw ApprovalDiagnostic.Reason.incomplete }
        self.report = report
        fingerprint = policy.configFingerprint
        engine = evidence.dockerHistory.engineId
        if containers {
            (candidates, held) = try evidence.engineReview(report, data: data, binding: imageBinding)
            return
        }
        var candidates = [Target]()
        var held = [CleanupOutcome]()
        var identities = Set<String>()
        for (entry, row) in zip(report.entries, evidence.entries) {
            guard let kind = entry.kind, kind == .cache || (worktrees && kind == .worktree) else { continue }
            let item = CleanupItem(
                id: entry.id, name: entry.name,
                location: URL(filePath: entry.target, directoryHint: .isDirectory).deletingLastPathComponent()
                    .lastPathComponent,
                kind: kind, gigabytes: entry.estimatedBytes.map { Double($0) / 1e9 },
                includes: Self.coveredIDs(entry, in: report))
            if entry.canRemove {
                let target = try Self.reviewedFolder(item, entry, row, at: report.observedAt)
                let key = kind == .worktree ? "rootId" : "targetId"
                guard let identity = target.proof[key], identities.insert(identity).inserted else {
                    throw ApprovalDiagnostic.Reason.invalidTarget
                }
                candidates.append(target)
            } else {
                held.append(CleanupOutcome(item: item, status: .held(entry.reason ?? "Held")))
            }
        }
        try Self.validateCoverage(candidates)
        self.candidates = candidates
        self.held = held
    }

    private static func coveredIDs(_ entry: ReportEntry, in report: DailyStorageReport) -> Set<String> {
        guard entry.kind == .worktree && entry.canRemove else { return [] }
        return Set(
            report.entries.filter {
                $0.kind == .cache && $0.target.utf8.starts(with: (entry.target + "/").utf8)
            }.map(\.id))
    }

    private static func validateCoverage(_ candidates: [Target]) throws {
        let byID = Dictionary(grouping: candidates, by: { $0.item.id })
        for checkout in candidates where checkout.item.kind == .worktree {
            for id in checkout.item.includes {
                guard let cache = byID[id]?.first,
                    cache.proof["root"]?.utf8.elementsEqual(checkout.target.utf8) == true,
                    ["head", "rootId", "fingerprint"].allSatisfy({ cache.proof[$0] == checkout.proof[$0] })
                else { throw ApprovalDiagnostic.Reason.invalidTarget }
            }
        }
    }

    private static func reviewedFolder(
        _ item: CleanupItem, _ entry: ReportEntry, _ row: CacheEvidence.Row, at observation: Date
    ) throws -> Target {
        let path = entry.target
        let proof: [String: String]
        if item.kind == .worktree {
            guard let identity = row.worktreeIdentity, row.approval == nil,
                ["rootId", "projectId", "head", "branch", "registrationId", "fingerprint"].allSatisfy({
                    identity[$0]?.isEmpty == false
                }), PilotPermit.accepts(path: path, batches: true, worktrees: true),
                ["fixture", "second project"].contains(item.name)
            else { throw ApprovalDiagnostic.Reason.invalidTarget }
            proof = identity
        } else {
            guard let cache = row.approval, let root = cache["root"], root.hasPrefix("/"), root != "/",
                path.utf8.starts(with: (root + "/").utf8), !path.contains("\0"),
                path.dropFirst().split(separator: "/", omittingEmptySubsequences: false).allSatisfy({
                    !$0.isEmpty && $0 != "." && $0 != ".."
                }),
                [".next", ".next-local", "node_modules"].contains(item.name),
                ["rootId", "head", "targetId", "fingerprint", "outputFingerprint"].allSatisfy({
                    cache[$0]?.isEmpty == false
                })
            else { throw ApprovalDiagnostic.Reason.invalidTarget }
            proof = cache
        }
        guard
            let kind = row.activityKind, ["automated", "human-or-unattributed"].contains(kind),
            let activity = row.lastActivityAt,
            let last = try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(activity),
            last <= observation, (entry.estimatedBytes ?? 0) >= 0
        else { throw ApprovalDiagnostic.Reason.invalidTarget }
        return Target(
            item: item, target: path, idleDays: SampleRules.elapsedDays(since: last, at: observation),
            automated: kind == "automated", action: entry.action, proof: proof)
    }
}
