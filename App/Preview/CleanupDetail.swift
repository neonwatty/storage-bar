enum CleanupDetail: Hashable, Identifiable {
    case selection
    case held

    var id: Self { self }

    var title: String {
        switch self {
        case .selection: "Edit Selection"
        case .held: "Held Items"
        }
    }
}
