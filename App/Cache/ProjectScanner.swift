import Foundation

/// A test launcher owns the other ends of these pipes and creates its own disposable repositories.
/// This mode neither reads the daily report folder nor invokes the installed scan worker.
actor ProjectScanner: PolicyScanner {
    enum Operation {
        case scan
        case savePolicy(PilotPermit.PolicyEdit)
        case perform(token: String, id: UUID, targets: [String], index: Int)
    }

    private enum Field: CodingKey { case requestID, operation, token, id, targets, index, policy }

    struct Request: Encodable {
        let requestID = UUID()
        let operation: Operation

        func encode(to encoder: any Encoder) throws {
            var fields = encoder.container(keyedBy: Field.self)
            try fields.encode(requestID, forKey: .requestID)
            switch operation {
            case .scan:
                try fields.encode("scan", forKey: .operation)
            case .savePolicy(let update):
                try fields.encode("savePolicy", forKey: .operation)
                try fields.encode(update, forKey: .policy)
            case .perform(let token, let id, let targets, let index):
                try fields.encode("perform", forKey: .operation)
                try fields.encode(token, forKey: .token)
                try fields.encode(id, forKey: .id)
                try fields.encode(targets, forKey: .targets)
                try fields.encode(index, forKey: .index)
            }
        }
    }

    struct Reply: Decodable {
        let requestID: UUID
        let error: Bool?
        let report: Data?
        let token: String?
        let target: String?
        let status: String?
        var detail: String?
        var policy: PolicySnapshot?
    }

    private var review: (token: String, observation: UUID)?
    private let containers: Bool
    private let imageClock: ImageReviewClock?
    private let policyEnabled: Bool
    private(set) var settings: PolicySnapshot?
    private let exchange: @Sendable (Request) async throws -> Reply

    static func paired(_ worker: WorkerLink) -> ProjectScanner {
        ProjectScanner(
            containers: WorkerPair.testingContainers, imageClock: ReviewClock.imageClock,
            policyEnabled: WorkerPair.testingPolicy
        ) {
            try await worker.exchange($0)
        }
    }

    init(
        containers: Bool = false, imageClock: ImageReviewClock? = nil, policyEnabled: Bool = false,
        exchange: @escaping @Sendable (Request) async throws -> Reply = ProjectPipe.exchange
    ) {
        self.containers = containers
        self.imageClock = containers ? imageClock : nil
        self.policyEnabled = policyEnabled && !containers && imageClock == nil
        self.exchange = exchange
    }

    func scan() async throws -> SamplePlan {
        review = nil
        settings = nil
        let request = Request(operation: .scan)
        let requested = Date.now
        let reply = try await exchange(request)
        guard request.requestID == reply.requestID, reply.error != true, let data = reply.report,
            let token = reply.token, UUID(uuidString: token) != nil
        else { throw ReportReadError.unsupported }
        let plan: SamplePlan
        if let imageClock {
            plan = try imageClock.plan(data, requested: requested, received: .now)
        } else {
            plan = try SamplePlan(
                cacheReport: data, now: ReviewClock.now, worktrees: WorkerPair.testingWorktrees, containers: containers)
        }
        if policyEnabled {
            guard let policy = reply.policy, policy.valid, policy.configFingerprint == plan.fingerprint
            else { throw WorkerWire.Failure.incompatible }
            settings = policy
        }
        review = (token, plan.report.observationID)
        return plan
    }

    func save(_ update: PilotPermit.PolicyEdit) async throws -> PolicySnapshot {
        guard policyEnabled, let previous = settings, previous.configFingerprint == update.expected else {
            throw WorkerWire.Failure.incompatible
        }
        review = nil
        settings = nil
        let request = Request(operation: .savePolicy(update))
        let reply = try await exchange(request)
        guard request.requestID == reply.requestID, reply.error != true, let saved = reply.policy,
            saved.valid, saved.editable == update.editable, saved.configFingerprint != update.expected,
            saved.choices == previous.choices, saved.builtInProtectedPaths == previous.builtInProtectedPaths
        else { throw WorkerWire.Failure.incompatible }
        settings = saved
        return saved
    }

    func perform(_ approval: SampleApproval, index: Int) async throws -> CleanupOutcome.Status {
        let targets = approval.targets.map(\.target)
        guard let review, approval.plan.report.observationID == review.observation, targets.indices.contains(index)
        else { throw ApprovalDiagnostic.Reason.reportChanged }
        let image = approval.targets[index].item.kind == .image
        guard !image || (imageClock != nil && targets.count == 1) else {
            throw ApprovalDiagnostic.Reason.invalidTarget
        }
        let request = Request(
            operation: .perform(token: review.token, id: approval.id, targets: targets, index: index))
        let reply = try await exchange(request)
        guard request.requestID == reply.requestID, reply.error != true,
            reply.target?.utf8.elementsEqual(targets[index].utf8) == true
        else { throw ReportReadError.unsupported }
        return image ? imageOutcome(reply) : outcome(for: reply)
    }

    private func imageOutcome(_ reply: Reply) -> CleanupOutcome.Status {
        switch (reply.status, reply.detail) {
        case ("removed", nil): .removed
        case ("held", "requiresForce"): .held("Removal requires force")
        case ("held", nil): .held("Scan again to review this image")
        case ("unverified", "partialImageRequiresForce"):
            .unverified("Some tags were removed. Docker refused to continue without force.")
        case ("unverified", "partialImage"): .unverified("Partial removal. Check remaining tags and digests.")
        default: .unverified("Check the image and references on the original engine")
        }
    }

    private func outcome(for reply: Reply) -> CleanupOutcome.Status {
        if containers {
            switch reply.status {
            case "removed": return .removed
            // A stopped batch also holds siblings the worker never inspected.
            case "held": return .held("Scan again to review this container")
            default: return .unverified("Check the container on the original engine")
            }
        }
        switch reply.status {
        case "removed": return .removed
        case "alreadyRemoved": return .alreadyRemoved
        case "held": return .held("Review again after scanning")
        case "error": return .failed("Couldn’t remove item")
        default: return .unverified("Check the item before retrying")
        }
    }
}
