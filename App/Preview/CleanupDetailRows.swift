import SwiftUI

struct CleanupDetailRows: View {
    let detail: CleanupDetail
    let preview: CleanupPreview

    var body: some View {
        ForEach(CleanupItem.Kind.allCases, id: \.self) { kind in
            switch detail {
            case .selection:
                let items = preview.rows.filter { $0.kind == kind }
                if !items.isEmpty {
                    Section(kind.title) {
                        ForEach(items) { item in
                            CleanupItemRow(item: item, preview: preview)
                        }
                    }
                }
            case .held:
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
