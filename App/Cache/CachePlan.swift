import Foundation

private struct CacheEvidence: Decodable {
    struct Row: Decodable {
        let approval: [String: String]?
        let lastActivityAt: String?
        let activityKind: String?
    }

    struct Engine: Decodable {
        let engineId: String
        let observedAt: String
    }

    let entries: [Row]
    let reviewPolicy: SamplePlanMetadata.Policy
    let dockerHistory: Engine
    let observedAt: String
}

/// Only generated output can enter a cache batch. Daily Report stays read-only.
extension SamplePlan {
    init(cacheReport data: Data, now: Date) throws {
        let report = try DailyStorageReport.decode(data)
        let evidence = try JSONDecoder().decode(CacheEvidence.self, from: data)
        let policy = evidence.reviewPolicy
        guard report.complete, report.isFresh(at: now), policy.liveCodex,
            policy.configFingerprint.wholeMatch(of: /[a-f0-9]{64}/) != nil,
            !evidence.dockerHistory.engineId.isEmpty, evidence.dockerHistory.observedAt == evidence.observedAt,
            Set(report.entries.map(\.target)).count == report.entries.count
        else { throw ApprovalDiagnostic.Reason.incomplete }
        var candidates = [Target]()
        var held = [CleanupOutcome]()
        var identities = Set<String>()
        for (entry, row) in zip(report.entries, evidence.entries) where entry.kind == .cache {
            let item = CleanupItem(
                id: entry.id, name: entry.name,
                location: URL(filePath: entry.target, directoryHint: .isDirectory).deletingLastPathComponent()
                    .lastPathComponent,
                kind: .cache, gigabytes: entry.estimatedBytes.map { Double($0) / 1e9 })
            if entry.canRemove {
                let target = try Self.reviewedCache(item, entry, row, at: report.observedAt)
                guard let identity = target.proof["targetId"], identities.insert(identity).inserted else {
                    throw ApprovalDiagnostic.Reason.invalidTarget
                }
                candidates.append(target)
            } else {
                held.append(CleanupOutcome(item: item, status: .held(entry.reason ?? "Held")))
            }
        }
        self.report = report
        fingerprint = policy.configFingerprint
        engine = evidence.dockerHistory.engineId
        self.candidates = candidates
        self.held = held
    }

    private static func reviewedCache(
        _ item: CleanupItem, _ entry: ReportEntry, _ row: CacheEvidence.Row, at observation: Date
    ) throws -> Target {
        let path = entry.target
        guard let proof = row.approval, let root = proof["root"], root.hasPrefix("/"), root != "/",
            path.utf8.starts(with: (root + "/").utf8), !path.contains("\0"),
            path.dropFirst().split(separator: "/", omittingEmptySubsequences: false).allSatisfy({
                !$0.isEmpty && $0 != "." && $0 != ".."
            }),
            [".next", ".next-local", "node_modules"].contains(item.name),
            ["rootId", "head", "targetId", "fingerprint", "outputFingerprint"].allSatisfy({
                proof[$0]?.isEmpty == false
            }),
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
