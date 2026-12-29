import Foundation
import Observation

@MainActor
@Observable
final class PolicyEditor {
    private let runner: CacheRunner
    private(set) var saved: PolicySnapshot?
    private(set) var saving = false
    private(set) var requiresScan = false
    private(set) var uncertain = false
    var draft = PilotPermit.PolicyRules(
        generatedDays: 7, worktreeDays: 7, stoppedDays: 7, protectedPaths: [])

    init(runner: CacheRunner) { self.runner = runner }

    var changed: Bool { saved.map { $0.editable != draft } ?? false }

    var humanDays: Int {
        if let saved, draft.generatedDays == saved.editable.generatedDays { return saved.humanOrUnattributedDays }
        return max(14, draft.generatedDays)
    }

    var generatedDays: Int {
        get { draft.generatedDays }
        set {
            draft.generatedDays = newValue
            draft.worktreeDays = max(draft.worktreeDays, newValue)
        }
    }

    subscript(protecting path: String) -> Bool {
        get { draft.protectedPaths.contains(path) }
        set {
            guard let saved, saved.choices.contains(path) else { return }
            draft.protectedPaths = saved.choices.filter {
                $0 == path ? newValue : draft.protectedPaths.contains($0)
            }
        }
    }

    func refresh(for plan: SamplePlan?) async throws {
        guard let plan, let snapshot = await runner.policySnapshot(), snapshot.valid,
            snapshot.configFingerprint == plan.fingerprint
        else { throw WorkerWire.Failure.incompatible }
        saved = snapshot
        draft = snapshot.editable
        requiresScan = false
        uncertain = false
    }

    func cancel() {
        if let saved, !saving { draft = saved.editable }
    }

    func save() async {
        guard let saved, changed, !saving else { return }
        saving = true
        requiresScan = true
        defer { saving = false }
        do {
            let update = PilotPermit.PolicyEdit(expected: saved.configFingerprint, editable: draft)
            let result = try await runner.savePolicy(update)
            self.saved = result
            draft = result.editable
        } catch {
            self.saved = nil
            uncertain = true
        }
    }
}
