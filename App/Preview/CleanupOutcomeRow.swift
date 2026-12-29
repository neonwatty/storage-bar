import SwiftUI

struct CleanupOutcomeRow: View {
    let result: CleanupOutcome
    var showStatus = false

    var body: some View {
        LabeledContent {
            VStack(alignment: .trailing, spacing: 2) {
                if showStatus {
                    Text(result.status.title)
                }
                if let detail = result.status.detail {
                    Text(detail)
                        .font(showStatus ? .caption : .body)
                        .foregroundStyle(.secondary)
                }
            }
        } label: {
            if result.item.imageID != nil {
                ImageEffectLabel(item: result.item)
            } else if result.item.containerID != nil {
                ContainerLabel(item: result.item)
            } else if let path = result.cachePath {
                Text(verbatim: path)
                    .monospaced()
                    .fixedSize(horizontal: false, vertical: true)
                    .textSelection(.enabled)
            } else {
                Text(result.item.name)
                Text(result.item.location)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(accessibilityText)
    }

    private var accessibilityText: String {
        [
            result.item.name, result.item.containerID, result.item.location,
            result.item.imageReferences?.tags.joined(separator: ", "),
            result.item.imageReferences?.digests.joined(separator: ", "),
            showStatus ? result.status.title : nil, result.status.detail
        ]
        .compactMap { $0 }
        .joined(separator: ", ")
    }
}
