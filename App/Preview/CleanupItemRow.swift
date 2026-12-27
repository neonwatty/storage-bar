import SwiftUI

struct CleanupItemRow: View {
    let item: CleanupItem
    let preview: CleanupPreview

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 3) {
                Text(item.name)
                Text(context)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            if preview.usesCaches(for: item) {
                Button("Use Worktree", action: useWorktree)
            } else {
                if !item.includes.isEmpty {
                    Button("Caches Only", action: useCaches)
                }
                Button(isIncluded ? "Skip" : "Include", action: toggle)
                    .accessibilityLabel("\(isIncluded ? "Skip" : "Include") \(item.name)")
            }
        }
        .buttonStyle(.bordered)
        .controlSize(.small)
    }

    private var isIncluded: Bool { preview.included.contains(item) }

    private var context: String {
        if preview.usesCaches(for: item) { return "\(item.location) · Caches only" }
        if !isIncluded { return "\(item.location) · Skipped" }
        if !item.includes.isEmpty { return "\(item.location) · Includes \(item.includes.count) caches" }
        return item.location
    }

    private func toggle() { preview.toggle(item) }

    private func useCaches() { preview.useCaches(for: item) }

    private func useWorktree() { preview.useWorktree(item) }
}
