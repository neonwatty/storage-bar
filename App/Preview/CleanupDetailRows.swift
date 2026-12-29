import SwiftUI

struct CleanupDetailRows: View {
    let detail: CleanupDetail
    let preview: CleanupPreview

    struct Group: Identifiable {
        let id: CleanupItem.ID
        let kind: CleanupItem.Kind
        var items: [CleanupItem]
    }

    // Only combine adjacent rows. The scanner consumes the selection in report order.
    static func sections(_ rows: [CleanupItem]) -> [Group] {
        var groups: [Group] = []
        for item in rows {
            if groups.last?.kind == item.kind {
                groups[groups.count - 1].items.append(item)
            } else {
                groups.append(Group(id: item.id, kind: item.kind, items: [item]))
            }
        }
        return groups
    }

    var body: some View {
        switch detail {
        case .selection:
            ForEach(Self.sections(preview.rows)) { group in
                Section(group.kind.title) {
                    ForEach(group.items) { item in
                        CleanupItemRow(item: item, preview: preview)
                    }
                }
            }
        case .held:
            ForEach(CleanupItem.Kind.allCases, id: \.self) { kind in
                let items = preview.held.filter { $0.item.kind == kind }
                if !items.isEmpty {
                    Section(kind.title) {
                        ForEach(items) { result in
                            CleanupOutcomeRow(result: result)
                        }
                    }
                }
            }
        }
    }
}
