import SwiftUI

struct ImageEffectLabel: View {
    let item: CleanupItem
    var showReferences = true

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(item.location)
                .foregroundStyle(.secondary)
            Text(verbatim: item.name)
                .font(.caption.monospaced())
            if let references = item.imageReferences {
                if showReferences {
                    Text("Tags").font(.caption.bold())
                    ForEach(references.tags, id: \.self) { tag in
                        Text(verbatim: tag).font(.caption.monospaced())
                    }
                    if !references.digests.isEmpty {
                        Text("Repository digests").font(.caption.bold())
                        ForEach(references.digests, id: \.self) { digest in
                            Text(verbatim: digest).font(.caption.monospaced())
                        }
                    }
                } else {
                    Text(verbatim: references.tags.joined(separator: ", "))
                        .font(.caption)
                }
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .textSelection(.enabled)
    }
}
