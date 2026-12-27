import SwiftUI

struct CleanupDetailRows: View {
    let detail: CleanupDetail
    let preview: CleanupPreview

    var body: some View {
        switch detail {
        case .selection:
            Section("Ready") {
                readyRows(preview.rows)
            }
        case .held:
            Section("Held") {
                heldRows(preview.held)
            }
        case .category(let kind):
            Section("Ready") {
                readyRows(preview.rows.filter { $0.kind == kind })
            }
            Section("Held") {
                heldRows(preview.held.filter { $0.item.kind == kind })
            }
        }
    }

    @ViewBuilder
    private func readyRows(_ items: [CleanupItem]) -> some View {
        if items.isEmpty {
            Text("Nothing ready to clean")
                .foregroundStyle(.secondary)
        } else {
            ForEach(items) { item in
                CleanupItemRow(item: item, preview: preview)
            }
        }
    }

    @ViewBuilder
    private func heldRows(_ items: [CleanupOutcome]) -> some View {
        if items.isEmpty {
            Text("No held items")
                .foregroundStyle(.secondary)
        } else {
            ForEach(items) { item in
                CleanupOutcomeRow(result: item)
            }
        }
    }
}
