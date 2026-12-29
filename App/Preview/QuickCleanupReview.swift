import SwiftUI

struct QuickCleanupReview: View {
    @State private var detail: CleanupDetail?
    @State private var showsReadOnly = false

    let preview: CleanupPreview

    var body: some View {
        Form {
            Section {
                ReviewSpaceRow(available: preview.available, scannedAt: preview.scannedAt)
            }
            ReviewRequestNotice(preview: preview)
            Section {
                VStack(alignment: .leading, spacing: 7) {
                    Text(headline)
                        .font(.title2.weight(.semibold))
                        .accessibilityAddTraits(.isHeader)
                    if preview.runner != nil && !preview.usesProjects {
                        Text("Empty test folders · Sample sizes").foregroundStyle(.secondary)
                    }
                    CleanupBatchSummary(items: preview.included, routine: preview.isRoutine)
                    if preview.isRoutine, let targets = preview.review?.targets {
                        ForEach(targets.filter { $0.target.hasPrefix("/") }, id: \.item.id) { target in
                            Text(verbatim: target.target)
                                .font(.caption.monospaced())
                                .fixedSize(horizontal: false, vertical: true)
                                .textSelection(.enabled)
                            ForEach(target.item.coveredOutputs, id: \.self) { path in
                                Text("Includes \(path)")
                                    .font(.caption)
                                    .fixedSize(horizontal: false, vertical: true)
                                    .textSelection(.enabled)
                            }
                        }
                    }
                    if !preview.canIncludeAll {
                        Text("Review one image at a time.").font(.callout)
                    }
                    if !preview.ready.isEmpty {
                        Button("Edit Selection…") { detail = .selection }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 4)
            }
            if !preview.held.isEmpty || !preview.readOnlyItems.isEmpty {
                Section {
                    if !preview.held.isEmpty {
                        ReviewHeldRow(count: preview.held.count) { detail = .held }
                    }
                    if !preview.readOnlyItems.isEmpty {
                        LabeledContent("Other items · Read only") {
                            Button("View…") { showsReadOnly = true }
                        }
                    }
                }
            }
        }
        .formStyle(.grouped)
        .task { await preview.monitorRequests() }
        .sheet(item: $detail) { detail in
            CleanupDetailSheet(detail: detail, preview: preview)
        }
        .sheet(isPresented: $showsReadOnly) {
            ReportItemList(title: "Other Items · Read Only", entries: preview.readOnlyItems)
        }
    }

    private var headline: String {
        let count = preview.included.count
        if count > 0 && count < preview.ready.count {
            return count == 1 ? "1 item selected" : "\(count) items selected"
        }
        switch count {
        case 0: return preview.ready.isEmpty ? "Nothing to clean" : "No items selected"
        case 1: return "1 item ready"
        default: return "\(count) items ready"
        }
    }
}
