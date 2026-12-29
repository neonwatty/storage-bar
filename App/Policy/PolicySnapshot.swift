import Foundation

/// The two protection choices come from the signed fixture. The app never
/// supplies a config location, project root or arbitrary path to the worker.
struct PolicySnapshot: Decodable, Equatable, Sendable {
    let schemaVersion: Int
    let configFingerprint: String
    let editable: PilotPermit.PolicyRules
    let humanOrUnattributedDays: Int
    let builtInProtectedPaths: [String]
    let imageReviewDays: Int
    let choices: [String]

    var valid: Bool {
        schemaVersion == 1 && configFingerprint.wholeMatch(of: /[0-9a-f]{64}/) != nil
            && editable.generatedDays >= 7 && editable.worktreeDays >= editable.generatedDays
            && editable.stoppedDays > 0 && humanOrUnattributedDays == max(editable.generatedDays, 14)
            && imageReviewDays == 30 && !builtInProtectedPaths.isEmpty
            && choices.count == 2 && Set(choices).count == choices.count
            && choices.allSatisfy { PilotPermit.accepts(path: $0) }
            && Set(editable.protectedPaths).isSubset(of: choices)
    }
}

protocol PolicyScanner: CacheScanner {
    var settings: PolicySnapshot? { get async }
    func save(_ update: PilotPermit.PolicyEdit) async throws -> PolicySnapshot
}
