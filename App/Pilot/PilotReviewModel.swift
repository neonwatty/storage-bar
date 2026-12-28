import Foundation
import Observation

@MainActor
@Observable
final class PilotReviewModel {
    enum Phase {
        case idle, scanning, ready, removing, expired, unavailable
    }

    private let runner: CacheRunner
    private let recorder = SampleRecorder()
    private let session = UUID()
    private var plan: SamplePlan?

    private(set) var phase = Phase.idle
    private(set) var choices: [SamplePlan.Target] = []
    private(set) var selection: SampleApproval?
    private(set) var receipt: PilotReceipt?

    convenience init() {
        let worker = WorkerLink()
        self.init(
            runner: CacheRunner(
                base: URL.applicationSupportDirectory.appending(path: "StorageBar/CachePilot"),
                scanner: ProjectScanner { try await worker.exchange($0) }, singleUse: true))
    }

    init(runner: CacheRunner) {
        self.runner = runner
    }

    func scan() async {
        guard phase != .scanning, phase != .removing else { return }
        phase = .scanning
        selection = nil
        choices = []
        plan = nil
        do {
            let snapshot = try await runner.scan()
            if let record = snapshot.history.first ?? receipt?.record {
                let fromHistory = !recorder.attempts.contains { $0.id == record.id }
                receipt = PilotReceipt(record, report: snapshot.plan?.report, fromHistory: fromHistory)
            }
            guard let latest = snapshot.plan else {
                phase = .unavailable
                return
            }
            if receipt == nil {
                plan = latest
                choices = latest.candidates.filter { Self.canReview($0) }
            }
            phase = .ready
        } catch {
            if let record = receipt?.record { receipt = PilotReceipt(record) }
            phase = .unavailable
        }
    }

    private static func canReview(_ target: SamplePlan.Target) -> Bool {
        let path = target.target
        return target.item.kind == .cache && target.action == "remove" && target.item.gigabytes != nil
            && PilotPermit.accepts(path: path)
    }

    func choose(_ target: SamplePlan.Target) {
        guard phase == .ready, receipt == nil, let plan,
            let choice = choices.first(where: { $0.target.utf8.elementsEqual(target.target.utf8) })
        else { return }
        selection = SampleApproval(
            id: UUID(), session: session, plan: plan, scannedAt: plan.report.observedAt,
            rules: SampleRules(), items: [choice.item])
    }

    func back() {
        guard phase == .ready else { return }
        selection = nil
    }

    func remove(_ reviewed: SampleApproval, at now: Date = .now) async {
        guard phase == .ready, receipt == nil, let plan, let current = selection else { return }
        guard recorder.record(reviewed, current: current, latest: plan.report, now: now, awaitJournal: true)
        else {
            selection = nil
            phase = .expired
            return
        }

        phase = .removing
        selection = nil
        choices = []
        do {
            // Dispatch only the original selection, never a replacement supplied by a view callback.
            let record = try await runner.execute(current, current: current) { [recorder] in
                await recorder.consume(current)
            } progress: { _ in
                current.rules
            }
            receipt = PilotReceipt(record)
        } catch {
            recorder.reject(current, reason: error as? ApprovalDiagnostic.Reason ?? .journalUnavailable)
        }
        phase = .idle
        await scan()
        if receipt == nil {
            phase = .unavailable
            choices = []
        }
    }
}
