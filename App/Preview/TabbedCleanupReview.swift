import SwiftUI

struct TabbedCleanupReview: View {
    @Binding var detail: CleanupDetail

    let preview: CleanupPreview

    var body: some View {
        TabView(selection: $detail) {
            Tab(value: CleanupDetail.selection) {
                Form {
                    CleanupBatchSummary(items: preview.included)
                    CleanupDetailRows(detail: .selection, preview: preview)
                }
                .formStyle(.grouped)
            } label: {
                Text("Ready (\(preview.ready.count))")
            }
            Tab(value: CleanupDetail.held) {
                Form {
                    CleanupDetailRows(detail: .held, preview: preview)
                }
                .formStyle(.grouped)
            } label: {
                Text("Held (\(preview.held.count))")
            }
        }
        .onAppear {
            if preview.ready.isEmpty { detail = .held }
        }
    }
}
