import SwiftUI

struct ContainerLabel: View {
    let item: CleanupItem

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(verbatim: item.name)
            if let identifier = item.containerID {
                Text(verbatim: identifier)
                    .font(.caption.monospaced())
                    .textSelection(.enabled)
            }
            Text(item.location)
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .fixedSize(horizontal: false, vertical: true)
    }
}
