import SwiftUI

struct CleanupItemRow: View {
    let item: CleanupItem
    let preview: CleanupPreview

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 3) {
                Text(item.name)
                Text([context, estimate].compactMap { $0 }.joined(separator: " · "))
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            if preview.usesCaches(for: item) {
                Button("Use Worktree", action: useWorktree)
            } else {
                if preview.hasCaches(for: item) {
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
        if preview.hasCaches(for: item) { return "\(item.location) · Includes \(item.includes.count) caches" }
        return item.location
    }

    private var estimate: String? {
        guard !preview.usesCaches(for: item) else { return nil }
        guard let size = item.gigabytes else { return "Size unknown" }
        return "\(size.formatted(.number.precision(.fractionLength(1)))) GB"
    }

    private func toggle() { preview.toggle(item) }

    private func useCaches() { preview.useCaches(for: item) }

    private func useWorktree() { preview.useWorktree(item) }
}
