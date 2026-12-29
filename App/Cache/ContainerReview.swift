import Foundation

extension CacheEvidence {
    /// Only the bound scanner decides eligibility. Running jobs and images remain read-only.
    func containerReview(in report: DailyStorageReport) throws -> ([SamplePlan.Target], [CleanupOutcome]) {
        var candidates: [SamplePlan.Target] = []
        var held: [CleanupOutcome] = []
        var names = Set<String>()
        var runs = Set<String>()
        for (entry, row) in zip(report.entries, entries) where entry.kind == .container && entry.action == "remove" {
            guard PilotPermit.accepts(path: entry.target, batches: true, containers: true),
                let name = row.containerName, name.wholeMatch(of: /\/[A-Za-z0-9][A-Za-z0-9_.-]*/) != nil,
                names.insert(name).inserted, (entry.estimatedBytes ?? 0) >= 0
            else { throw ApprovalDiagnostic.Reason.invalidTarget }
            let days = row.stoppedDays(at: report.observedAt)
            let item = CleanupItem(
                id: entry.id, name: name,
                location: Self.stopAge(days),
                kind: .container, gigabytes: entry.estimatedBytes.map { Double($0) / 1e9 })
            guard entry.canRemove else {
                held.append(CleanupOutcome(item: item, status: .held(entry.reason ?? "Held")))
                continue
            }
            guard let days, let finishedAt = row.finishedAt, var proof = row.containerIdentity,
                proof["engineId"] == dockerHistory.engineId, proof["name"] == name,
                proof["image"]?.wholeMatch(of: /sha256:[a-f0-9]{64}/) != nil,
                proof["fingerprint"]?.wholeMatch(of: /[a-f0-9]{64}/) != nil,
                let run = proof["run"], run.hasPrefix("storagebar-"),
                let uuid = UUID(uuidString: String(run.dropFirst("storagebar-".count))),
                run == "storagebar-" + uuid.uuidString.lowercased(), row.approval == nil, row.worktreeIdentity == nil
            else { throw ApprovalDiagnostic.Reason.invalidTarget }
            runs.insert(run)
            proof["finishedAt"] = finishedAt
            candidates.append(
                SamplePlan.Target(
                    item: item, target: entry.target, idleDays: days, automated: false, action: entry.action,
                    proof: proof))
        }
        guard runs.count <= 1 else { throw ApprovalDiagnostic.Reason.invalidTarget }
        return (candidates, held)
    }

    private static func stopAge(_ days: Int?) -> String {
        guard let days else { return "Stop time unavailable" }
        if days == 0 { return "Stopped less than a day before scan" }
        return days == 1 ? "Stopped 1 day before scan" : "Stopped \(days) days before scan"
    }
}

extension CacheEvidence.Row {
    // The scan is millisecond-aligned. A nonzero sub-millisecond fraction of a stop
    // must not round down and make a held item look a whole day older.
    fileprivate func stoppedDays(at observation: Date) -> Int? {
        let format = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
        guard let finishedAt, !finishedAt.hasPrefix("0001-"),
            let match = finishedAt.wholeMatch(of: /([0-9-]{10}T[0-9:]{8})(?:\.([0-9]{1,9}))?Z/),
            let lastActivityAt, let last = try? format.parse(lastActivityAt)
        else { return nil }
        let fraction = String(match.2 ?? "") + "000"
        guard lastActivityAt == "\(match.1).\(fraction.prefix(3))Z",
            last.formatted(Date.ISO8601FormatStyle()).prefix(19) == match.1
        else { return nil }
        let adjustment = fraction.dropFirst(3).contains(where: { $0 != "0" }) ? 1 : 0
        let elapsed = Int((observation.timeIntervalSince(last) * 1000).rounded()) - adjustment
        return elapsed < 0 ? nil : elapsed / 86_400_000
    }
}
