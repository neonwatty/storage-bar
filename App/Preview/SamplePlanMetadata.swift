struct SamplePlanMetadata: Decodable {
    struct Image: Decodable {
        let id: String
        let kind: String
        let since: String
        let state: String
        let review: Bool
    }

    struct Row: Decodable {
        let sampleID: String
        let name: String
        let location: String
        let activityKind: String?
        let lastActivityAt: String?
        let approval: [String: String]?
        let worktreeIdentity: [String: String]?
    }

    struct Policy: Decodable {
        let configFingerprint: String
        let liveCodex: Bool
    }

    struct Docker: Decodable {
        let engineId: String
        let observedAt: String
        let objects: [Image]
    }

    let entries: [Row]
    let reviewPolicy: Policy
    let dockerHistory: Docker
}
