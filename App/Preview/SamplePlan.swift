import Foundation

/// The packaged scenario provides sample labels. Cache rehearsals use scanner evidence.
/// The live report reader never constructs a sample plan.
struct SamplePlan: Sendable {
    struct Target: Equatable, Sendable, Codable {
        let item: CleanupItem
        let target: String
        var idleDays: Int
        let automated: Bool
        let action: String
        let proof: [String: String]
    }

    let report: DailyStorageReport
    let fingerprint: String
    let engine: String
    let candidates: [Target]
    let held: [CleanupOutcome]

    func target(for item: CleanupItem) -> Target? {
        guard let source = candidates.first(where: { $0.item.id == item.id }) else { return nil }
        var expected = source.item
        // The estimate shrinks when a previous simulated batch removed covered caches.
        expected.gigabytes = item.gigabytes
        guard item == expected else { return nil }
        return Target(
            item: item, target: source.target, idleDays: source.idleDays, automated: source.automated,
            action: source.action, proof: source.proof)
    }

    static func load() async throws -> SamplePlan {
        try await Task.detached {
            guard let url = Bundle.main.url(forResource: "SamplePlan", withExtension: "json") else {
                throw ReportReadError.notFound
            }
            return try SamplePlan(fixture: Data(contentsOf: url))
        }.value
    }

    init(disposable source: SamplePlan, candidates: [Target], held: [CleanupOutcome]) {
        self.report = source.report
        self.fingerprint = source.fingerprint
        self.engine = source.engine
        self.candidates = candidates
        self.held = held
    }

    init(fixture: Data) throws {
        let report = try DailyStorageReport.decode(fixture)
        let metadata = try JSONDecoder().decode(SamplePlanMetadata.self, from: fixture)
        let rows = metadata.entries
        let dockerDate = try Date.ISO8601FormatStyle(includingFractionalSeconds: true)
            .parse(metadata.dockerHistory.observedAt)
        guard dockerDate == report.observedAt, metadata.reviewPolicy.liveCodex,
            !metadata.reviewPolicy.configFingerprint.isEmpty,
            !metadata.dockerHistory.engineId.isEmpty, Set(rows.map(\.sampleID)).count == rows.count,
            Set(report.entries.map(\.target)).count == rows.count
        else { throw ApprovalDiagnostic.Reason.invalidTarget }

        var candidates: [Target] = []
        var held: [CleanupOutcome] = []
        for (entry, row) in zip(report.entries, rows) {
            guard let kind = entry.kind, !row.sampleID.isEmpty, !entry.target.isEmpty else {
                throw ApprovalDiagnostic.Reason.invalidTarget
            }
            let item = CleanupItem(
                id: row.sampleID, name: row.name, location: row.location, kind: kind,
                gigabytes: entry.estimatedBytes.map { Double($0) / 1_000_000_000 },
                includes: Self.coveredCaches(of: entry, in: report, rows: rows))
            if entry.canRemove {
                let target = try Self.candidate(
                    item: item, entry: entry, row: row, docker: metadata.dockerHistory, at: report.observedAt)
                candidates.append(target)
            } else {
                held.append(CleanupOutcome(item: item, status: .held(entry.reason ?? "Held")))
            }
        }
        try Self.validateIdentities(candidates)
        self.report = report
        self.fingerprint = metadata.reviewPolicy.configFingerprint
        self.engine = metadata.dockerHistory.engineId
        self.candidates = candidates
        self.held = held
    }

    private static func coveredCaches(
        of entry: ReportEntry, in report: DailyStorageReport, rows: [SamplePlanMetadata.Row]
    ) -> Set<String> {
        guard entry.kind == .worktree else { return [] }
        return Set(
            zip(report.entries, rows).compactMap { child, row in
                guard child.kind == .cache, child.target.hasPrefix(entry.target + "/") else { return nil }
                return row.sampleID
            })
    }

    private static func validateIdentities(_ candidates: [Target]) throws {
        var identities = Set<String>()
        for candidate in candidates {
            let key: String?
            switch candidate.item.kind {
            case .cache: key = candidate.proof["targetId"]
            case .worktree: key = candidate.proof["rootId"]
            case .container, .image: key = candidate.target
            }
            guard let key, identities.insert(key).inserted else { throw ApprovalDiagnostic.Reason.invalidTarget }
        }
    }

    private static func candidate(
        item: CleanupItem, entry: ReportEntry, row: SamplePlanMetadata.Row,
        docker: SamplePlanMetadata.Docker, at observed: Date
    ) throws -> Target {
        let proof = try proof(for: entry, row: row, docker: docker)
        let timestamp = proof["since"] ?? row.lastActivityAt
        guard let timestamp,
            let activity = try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(timestamp),
            activity <= observed
        else { throw ApprovalDiagnostic.Reason.invalidTarget }
        let idleDays = SampleRules.elapsedDays(since: activity, at: observed)
        return Target(
            item: item, target: proof["id"] ?? entry.target, idleDays: idleDays,
            automated: row.activityKind == "automated", action: entry.action, proof: proof)
    }

    private static func proof(
        for entry: ReportEntry, row: SamplePlanMetadata.Row, docker: SamplePlanMetadata.Docker
    ) throws -> [String: String] {
        switch entry.kind {
        case .cache:
            guard let proof = row.approval, let root = proof["root"], entry.target.hasPrefix(root + "/"),
                ["head", "rootId", "targetId", "fingerprint", "outputFingerprint"].allSatisfy({
                    proof[$0]?.isEmpty == false
                })
            else { throw ApprovalDiagnostic.Reason.invalidTarget }
            return proof
        case .worktree:
            guard let proof = row.worktreeIdentity,
                ["head", "rootId", "projectId", "fingerprint"].allSatisfy({ proof[$0]?.isEmpty == false })
            else { throw ApprovalDiagnostic.Reason.invalidTarget }
            return proof
        case .container:
            guard let id = entry.target.wholeMatch(of: /.+ \(([a-f0-9]{64})\)/)?.1 else {
                throw ApprovalDiagnostic.Reason.invalidTarget
            }
            return ["engine": docker.engineId, "id": String(id)]
        case .image:
            guard entry.target.wholeMatch(of: /sha256:[a-f0-9]{64}/) != nil,
                let image = docker.objects.first(where: { $0.kind == "image" && $0.id == entry.target }),
                image.state == "unreferenced", image.review
            else {
                throw ApprovalDiagnostic.Reason.invalidTarget
            }
            return ["engine": docker.engineId, "id": entry.target, "since": image.since]
        case nil:
            throw ApprovalDiagnostic.Reason.invalidTarget
        }
    }
}
