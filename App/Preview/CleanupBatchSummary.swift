import SwiftUI

struct CleanupBatchSummary: View {
    let items: [CleanupItem]
    let routine: Bool

    var body: some View {
        if !items.isEmpty {
            VStack(alignment: .leading, spacing: 3) {
                Text(scope)
                Text(estimate)
            }
            .font(.subheadline)
            .foregroundStyle(.secondary)
            if routine, let image = items.first, image.imageReferences != nil {
                ImageEffectLabel(item: image, showReferences: false)
            } else if routine, items.contains(where: { $0.kind == .container }) {
                Text("Removes selected containers permanently. Images stay.")
                    .font(.callout)
                ForEach(items) { item in
                    ContainerLabel(item: item)
                }
            } else if routine {
                Text("Permanently removes the selected folders.")
                    .font(.callout)
                if items.contains(where: { $0.kind == .worktree }) {
                    Text("Worktrees include their caches. Branches stay.")
                        .font(.callout)
                }
                if items.contains(where: { $0.name == "node_modules" }) {
                    Text("Reinstall dependencies with `npm ci` before building.")
                        .font(.callout)
                }
            }
        }
    }

    private var scope: String {
        CleanupItem.Kind.allCases.compactMap { kind in
            let count = items.count { $0.kind == kind }
            return count > 0 ? kind.countLabel(count) : nil
        }
        .joined(separator: " · ")
    }

    private var estimate: String {
        if items.first?.imageReferences != nil { return "Space reclaimed depends on shared layers." }
        let sizes = items.compactMap(\.gigabytes)
        let unknownCount = items.count - sizes.count
        let total = CleanupItem.estimate(sizes.reduce(0, +))
        return [
            sizes.isEmpty ? nil : "≈\(total) estimated",
            unknownCount == 0 ? nil : "\(unknownCount) unknown"
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
    }
}
