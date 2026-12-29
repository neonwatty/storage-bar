import Foundation

/// A test launcher owns the other ends of these pipes and creates its own disposable repositories.
/// This mode neither reads the daily report folder nor invokes the installed scan worker.
actor ProjectScanner: CacheScanner {
    enum Operation {
        case scan
        case perform(token: String, id: UUID, targets: [String], index: Int)
    }

    private enum Field: CodingKey { case requestID, operation, token, id, targets, index }

    struct Request: Encodable {
        let requestID = UUID()
        let operation: Operation

        func encode(to encoder: any Encoder) throws {
            var fields = encoder.container(keyedBy: Field.self)
            try fields.encode(requestID, forKey: .requestID)
            switch operation {
            case .scan:
                try fields.encode("scan", forKey: .operation)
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
    }

    private var review: (token: String, observation: UUID)?
    private let containers: Bool
    private let exchange: @Sendable (Request) async throws -> Reply

    init(
        containers: Bool = WorkerPair.testingContainers,
        exchange: @escaping @Sendable (Request) async throws -> Reply = ProjectPipe.exchange
    ) {
        self.containers = containers
        self.exchange = exchange
    }

    func scan() async throws -> SamplePlan {
        review = nil
        let request = Request(operation: .scan)
        let reply = try await exchange(request)
        guard request.requestID == reply.requestID, reply.error != true, let data = reply.report,
            let token = reply.token, UUID(uuidString: token) != nil
        else { throw ReportReadError.unsupported }
        let plan = try SamplePlan(
            cacheReport: data, now: ReviewClock.now, worktrees: WorkerPair.testingWorktrees, containers: containers)
        review = (token, plan.report.observationID)
        return plan
    }

    func perform(_ approval: SampleApproval, index: Int) async throws -> CleanupOutcome.Status {
        let targets = approval.targets.map(\.target)
        guard let review, approval.plan.report.observationID == review.observation, targets.indices.contains(index)
        else { throw ApprovalDiagnostic.Reason.reportChanged }
        let request = Request(
            operation: .perform(token: review.token, id: approval.id, targets: targets, index: index))
        let reply = try await exchange(request)
        guard request.requestID == reply.requestID, reply.error != true,
            reply.target?.utf8.elementsEqual(targets[index].utf8) == true
        else { throw ReportReadError.unsupported }
        return outcome(for: reply)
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
