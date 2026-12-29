import SwiftUI

struct ReportItemRow: View {
    let item: ReportEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack {
                Text(item.name).fontWeight(.medium)
                Spacer()
                if let kind = item.kind {
                    Text(kind.title)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            if let detail = item.imageDetail {
                Text(detail)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            if let path = item.displayPath {
                Text(path)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
            }
            if let reason = item.reason {
                Text(verbatim: reason).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 3)
    }
}
