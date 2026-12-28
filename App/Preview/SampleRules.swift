import Foundation

struct SampleRules: Equatable, Codable, Sendable {
    static let days = 1...90

    var caches = 7
    var worktrees = 7
    var containers = 7
    var images = 30
    var keepsAtlasWorktrees = false

    static func elapsedDays(since activity: Date, at now: Date) -> Int {
        let days = (now.timeIntervalSince(activity) / 86_400).rounded(.down)
        return Int(exactly: days) ?? -1
    }

    func hold(for target: SamplePlan.Target, idleDays: Int) -> String? {
        let minimum = threshold(for: target)
        if idleDays < 0 { return "Invalid activity" }
        guard idleDays < minimum else { return nil }
        return "Idle \(idleDays) of \(minimum) days"
    }

    private func threshold(for target: SamplePlan.Target) -> Int {
        switch target.item.kind {
        case .cache: target.automated ? caches : max(14, caches)
        case .worktree: worktrees
        case .container: containers
        case .image: images
        }
    }
}
