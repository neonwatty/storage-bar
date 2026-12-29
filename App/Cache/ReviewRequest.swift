import Foundation

/// A suggestion from outside the app. Derive every displayed item from the
/// reviewed plan. The sender can only identify indices and expected effects.
struct ReviewRequest: Equatable, Sendable {
    let id: UUID
    let observation: UUID
    let deadline: Date
    let targets: [SamplePlan.Target]

    init(message: Data, digest: String, plan: SamplePlan, now: Date) throws {
        let wire = try JSONDecoder().decode(Wire.self, from: message)
        id = wire.id
        observation = plan.report.observationID
        deadline = Date(timeIntervalSince1970: Double(wire.expires) / 1000)
        guard deadline > now, deadline.timeIntervalSince(now) <= 120,
            wire.digest == digest, !wire.indices.isEmpty, wire.indices.count == wire.effects.count
        else { throw ApprovalDiagnostic.Reason.reportChanged }
        var selected: [SamplePlan.Target] = []
        var last = -1
        for (index, effect) in zip(wire.indices, wire.effects) {
            guard index > last, plan.candidates.indices.contains(index) else {
                throw ApprovalDiagnostic.Reason.invalidTarget
            }
            let target = plan.candidates[index]
            guard target.action == "remove", Self.effect(target) == effect else {
                throw ApprovalDiagnostic.Reason.invalidTarget
            }
            selected.append(target)
            last = index
        }
        let ids = Set(selected.map(\.item.id))
        guard selected.count == 1 || !selected.contains(where: { $0.item.kind == .image }),
            selected.allSatisfy({ $0.item.includes.isDisjoint(with: ids) })
        else { throw ApprovalDiagnostic.Reason.invalidTarget }
        targets = selected
    }

    func matches(_ approval: SampleApproval, now: Date) -> Bool {
        guard now < deadline, observation == approval.plan.report.observationID,
            targets == approval.targets, targets.count == approval.items.count
        else { return false }
        return zip(targets, approval.targets).allSatisfy { $0.target.utf8.elementsEqual($1.target.utf8) }
    }

    private static func effect(_ target: SamplePlan.Target) -> String {
        switch target.item.kind {
        case .worktree: "removeLinkedCheckoutKeepBranch"
        case .container: "removeStoppedContainerKeepImage"
        case .image: "removeImageAndReferences"
        case .cache:
            target.target.hasSuffix("/node_modules") ? "removeDependenciesRequireReinstall" : "removeGeneratedOutput"
        }
    }

    private struct Wire: Decodable {
        let id: UUID
        let expires: Int64
        let digest: String
        let indices: [Int]
        let effects: [String]

        init(from decoder: any Decoder) throws {
            var values = try decoder.unkeyedContainer()
            guard try values.decode(Int.self) == 1 else { throw ApprovalDiagnostic.Reason.invalidTarget }
            id = try values.decode(UUID.self)
            expires = try values.decode(Int64.self)
            digest = try values.decode(String.self)
            indices = try values.decode([Int].self)
            effects = try values.decode([String].self)
            guard values.isAtEnd else { throw ApprovalDiagnostic.Reason.invalidTarget }
        }
    }
}
