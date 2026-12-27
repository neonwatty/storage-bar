enum PreviewScenario: String, CaseIterable, Identifiable {
    case ready = "Ready"
    case empty = "Nothing to clean"
    case stale = "Scan out of date"
    case offline = "OrbStack offline"
    case changed = "Item changes"
    case alreadyRemoved = "Item already gone"

    var id: Self { self }

    var canReview: Bool { self != .stale && self != .offline }

    var message: String {
        switch self {
        case .stale: "Run a new scan to review current items."
        case .offline: "Open OrbStack, then scan again."
        default: "Nothing to clean."
        }
    }
}
