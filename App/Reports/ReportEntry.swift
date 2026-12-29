import Foundation

struct ReportEntry: Decodable, Identifiable, Sendable {
    let resource: String
    let action: String
    let decision: String
    let target: String
    let project: String?
    let reasons: [String]
    let estimatedBytes: Int64?

    var id: String { "\(resource):\(action):\(target)" }

    var kind: CleanupItem.Kind? {
        switch resource {
        case "generated-output": .cache
        case "worktree": .worktree
        case "container": .container
        case "image", "docker-image": .image
        default: nil
        }
    }

    var canRemove: Bool { kind != nil && decision == "candidate" && action == "remove" }

    // Older daily scanners used "remove" without verifying the full image history.
    // A current daily report only offers images for review.
    var readyForReview: Bool {
        kind == .image ? action == "review" && decision == "candidate" : canRemove
    }

    var imageDetail: String? {
        guard kind == .image else { return nil }
        guard let estimatedBytes, estimatedBytes >= 0 else { return "Read only · Size unknown" }
        return "Read only · " + estimatedBytes.formatted(.byteCount(style: .file))
    }

    var name: String { target.hasPrefix("/") ? (target as NSString).lastPathComponent : target }

    var displayPath: String? { target.hasPrefix("/") ? target : project }

    var reason: String? {
        if kind == .image && canRemove {
            return "Image history needs verification."
        }
        if action == "stop" && decision == "candidate" {
            return "A running container requires a separate stop review."
        }
        if kind == nil {
            return "This report item is not supported."
        }
        return reasons.isEmpty ? nil : reasons.joined(separator: " · ")
    }

    func matches(_ query: String) -> Bool {
        query.isEmpty || target.localizedStandardContains(query) || (reason?.localizedStandardContains(query) ?? false)
    }
}
