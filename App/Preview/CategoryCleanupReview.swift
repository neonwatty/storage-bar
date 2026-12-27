import SwiftUI

struct CategoryCleanupReview: View {
    @State private var detail: CleanupDetail?

    let preview: CleanupPreview

    var body: some View {
        Form {
            Section {
                ForEach(CleanupItem.Kind.allCases, id: \.self) { kind in
                    LabeledContent {
                        Button("Details…") { detail = .category(kind) }
                            .accessibilityLabel("Details for \(kind.title)")
                    } label: {
                        Text(kind.title)
                        Text(categorySummary(kind))
                    }
                }
            } header: {
                CleanupBatchSummary(items: preview.included)
            }
        }
        .formStyle(.grouped)
        .sheet(item: $detail) { detail in
            CleanupDetailSheet(detail: detail, preview: preview)
        }
    }

    private func categorySummary(_ kind: CleanupItem.Kind) -> String {
        let ready = preview.ready.count { $0.kind == kind }
        let included = preview.included.count { $0.kind == kind }
        let held = preview.held.count { $0.item.kind == kind }
        let selected = included == ready ? "\(ready) ready" : "\(included) of \(ready) included"
        return "\(selected) · \(held) held"
    }
}
