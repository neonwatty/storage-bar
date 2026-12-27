import SwiftUI

struct ReportItemList: View {
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""

    let title: String
    let entries: [ReportEntry]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(title)
                    .font(.headline)
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                TextField("Find an item", text: $query)
                    .textFieldStyle(.roundedBorder)
                    .frame(maxWidth: 190)
            }
            .padding(16)
            let matches = entries.filter { $0.matches(query) }
            if matches.isEmpty {
                ContentUnavailableView(query.isEmpty ? "No items" : "No matching items", systemImage: "magnifyingglass")
            } else {
                List(matches) { item in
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
                        if let path = item.displayPath {
                            Text(path)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .lineLimit(2)
                        }
                        if let reason = item.reason {
                            Text(reason).foregroundStyle(.secondary)
                        }
                    }
                    .padding(.vertical, 3)
                }
                .listStyle(.inset)
            }
            Divider()
            HStack {
                Spacer()
                Button("Done", action: dismiss.callAsFunction)
                    .keyboardShortcut(.defaultAction)
            }
            .padding(16)
        }
        .frame(width: 560, height: 400)
    }
}
