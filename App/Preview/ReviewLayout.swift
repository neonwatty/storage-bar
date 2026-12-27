enum ReviewLayout: String, CaseIterable, Identifiable {
    case quick = "Quick Review"
    case tabs = "Ready / Held"
    case categories = "Categories"

    var id: Self { self }
}
