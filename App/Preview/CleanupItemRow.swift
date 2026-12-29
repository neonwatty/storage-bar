import SwiftUI

struct CleanupItemRow: View {
    let item: CleanupItem
    let preview: CleanupPreview

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 3) {
                if item.imageReferences != nil {
                    ImageEffectLabel(item: item)
                } else if preview.isRoutine, item.kind == .container {
                    ContainerLabel(item: item)
                } else if preview.isRoutine, let target = preview.plan?.target(for: item) {
                    Text(verbatim: target.target)
                        .monospaced()
                        .fixedSize(horizontal: false, vertical: true)
                        .textSelection(.enabled)
                    Text(activity(target))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    if item.kind == .worktree {
                        Text(coverage(target))
                            .font(.callout)
                    } else if item.name == "node_modules" {
                        Text("Reinstall with `npm ci` after cleanup.")
                            .font(.callout)
                    }
                } else {
                    Text(item.name)
                }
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

    private func activity(_ target: SamplePlan.Target) -> String {
        let source = target.automated ? "Automated" : "Human or unknown"
        return "\(target.idleDays) days idle · \(source)"
    }

    private func coverage(_ target: SamplePlan.Target) -> String {
        if preview.usesCaches(for: item) { return "Keep checkout" }
        let outputs =
            preview.plan?.candidates.filter { item.includes.contains($0.item.id) }
            .map { String($0.target.dropFirst(target.target.count + 1)) } ?? []
        return outputs.isEmpty ? "Keep branch" : "Keep branch · Includes " + outputs.joined(separator: ", ")
    }

    private var context: String? {
        if preview.isRoutine { return isIncluded || preview.usesCaches(for: item) ? nil : "Skipped" }
        if preview.usesCaches(for: item) { return "\(item.location) · Caches only" }
        if !isIncluded { return "\(item.location) · Skipped" }
        if preview.hasCaches(for: item) { return "\(item.location) · Includes \(item.includes.count) caches" }
        return item.location
    }

    private var estimate: String? {
        guard !preview.usesCaches(for: item) else { return nil }
        guard let size = item.gigabytes else { return "Size unknown" }
        return CleanupItem.estimate(size)
    }

    private func toggle() { preview.toggle(item) }

    private func useCaches() { preview.useCaches(for: item) }

    private func useWorktree() { preview.useWorktree(item) }
}
