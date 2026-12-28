import Foundation

struct SampleRules: Equatable {
    static let days = 1...90

    var caches = 7
    var worktrees = 7
    var containers = 7
    var images = 30
    var keepsAtlasWorktrees = false

    func threshold(for kind: CleanupItem.Kind) -> Int {
        switch kind {
        case .cache: caches
        case .worktree: worktrees
        case .container: containers
        case .image: images
        }
    }
}
