enum CleanupDetail: Hashable, Identifiable {
    case selection
    case held
    case category(CleanupItem.Kind)

    var id: Self { self }

    var title: String {
        switch self {
        case .selection: "Edit Selection"
        case .held: "Held Items"
        case .category(let kind): kind.title
        }
    }
}
