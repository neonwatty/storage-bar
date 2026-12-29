import Foundation

extension CacheEvidence {
    func engineReview(
        _ report: DailyStorageReport, data: Data, binding: WorkerPair.Binding?
    ) throws -> ([SamplePlan.Target], [CleanupOutcome]) {
        var (ready, held) = try containerReview(in: report)
        guard let binding else { return (ready, held) }
        guard binding.valid(images: true),
            ready.allSatisfy({
                $0.proof["run"] == binding.run && $0.proof["fingerprint"] == binding.fingerprint
            })
        else { throw ApprovalDiagnostic.Reason.invalidTarget }
        let images = try JSONDecoder().decode(ImageReview.self, from: data)
        try images.append(report, binding: binding, ready: &ready, held: &held)
        return (ready, held)
    }
}

/// The signed worker owns replay of the dated archive. Bind its verdict to
/// the same observation, engine, run and full set of effects in Quick Review.
private struct ImageReview: Decodable {
    struct Sample: Decodable {
        let id: String
        let kind: String
        let state: String
        let since: String
        let review: Bool
        let image: String?
    }

    struct History: Decodable {
        let engineId: String
        let objects: [Sample]
    }

    struct Identity: Decodable {
        let engineId: String
        let run: String
        let fingerprint: String
        let tags: [String]
        let digests: [String]
        let layers: [String]
        let references: [String]
        let since: String

        func matches(_ binding: WorkerPair.Binding) -> Bool {
            let allowedTags = [run + ":base", run + ":alias", run + ":sibling"]
            return run == binding.run && fingerprint == binding.fingerprint && references.isEmpty
                && !tags.isEmpty && Set(tags).count == tags.count && tags.allSatisfy(allowedTags.contains)
                && Set(digests).count == digests.count && digests.allSatisfy(validDigest)
                && !layers.isEmpty && layers.allSatisfy { $0.wholeMatch(of: /sha256:[0-9a-f]{64}/) != nil }
        }

        private func validDigest(_ value: String) -> Bool {
            let parts = value.components(separatedBy: "@")
            let repos = [run, "busybox", "library/busybox", "docker.io/library/busybox"]
            return parts.count == 2 && repos.contains(parts[0]) && parts[1].wholeMatch(of: /sha256:[0-9a-f]{64}/) != nil
        }

        var proof: [String: String] {
            [
                "run": run, "fingerprint": fingerprint, "engineId": engineId, "since": since,
                "tags": tags.joined(separator: "\n"), "digests": digests.joined(separator: "\n"),
                "layers": layers.joined(separator: "\n")
            ]
        }
    }

    struct Row: Decodable { let imageIdentity: Identity? }
    let entries: [Row]
    let dockerHistory: History

    func append(
        _ report: DailyStorageReport, binding: WorkerPair.Binding,
        ready: inout [SamplePlan.Target], held: inout [CleanupOutcome]
    ) throws {
        let samples = dockerHistory.objects
        guard samples.count == report.entries.count, Set(samples.map(\.id)) == Set(report.entries.map(\.target)),
            samples.filter({ $0.kind == "container" }).allSatisfy({ $0.image != nil })
        else { throw ApprovalDiagnostic.Reason.incomplete }
        var approvedRefs = Set<String>()
        for (entry, row) in zip(report.entries, entries) where entry.resource == "image" {
            guard entry.target.wholeMatch(of: /sha256:[a-f0-9]{64}/) != nil,
                let sample = samples.first(where: { $0.id == entry.target && $0.kind == "image" }),
                entry.action == "remove" || entry.action == "review"
            else { throw ApprovalDiagnostic.Reason.invalidTarget }
            var item = CleanupItem(id: entry.id, name: entry.target, location: "Image", kind: .image)
            guard entry.canRemove else {
                held.append(CleanupOutcome(item: item, status: .held(entry.reason ?? "Review only")))
                continue
            }
            guard let proof = row.imageIdentity, proof.matches(binding), proof.engineId == dockerHistory.engineId,
                proof.since == sample.since, sample.review, sample.state == "unreferenced",
                !samples.contains(where: { $0.image == entry.target }), entry.estimatedBytes == nil,
                let since = try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(sample.since),
                approvedRefs.isDisjoint(with: proof.tags + proof.digests)
            else { throw ApprovalDiagnostic.Reason.invalidTarget }
            let days = Int((report.observedAt.timeIntervalSince(since) * 1000).rounded()) / 86_400_000
            guard days >= 30 else { throw ApprovalDiagnostic.Reason.invalidTarget }
            approvedRefs.formUnion(proof.tags + proof.digests)
            item = CleanupItem(
                id: entry.id, name: entry.target, location: "Unreferenced for \(days) days", kind: .image,
                imageReferences: .init(tags: proof.tags, digests: proof.digests))
            ready.append(
                SamplePlan.Target(
                    item: item, target: entry.target, idleDays: days, automated: false, action: entry.action,
                    proof: proof.proof))
        }
    }
}
