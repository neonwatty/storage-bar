struct MenuBarIndicator {
    let eligibleCount: Int

    static let symbol = "internaldrive"

    var showsBadge: Bool { eligibleCount > 0 }

    var accessibilityLabel: String {
        switch eligibleCount {
        case 1: "StorageBar, one cleanup opportunity"
        case 2...: "StorageBar, \(eligibleCount) cleanup opportunities"
        default: "StorageBar"
        }
    }
}
