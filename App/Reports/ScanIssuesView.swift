import SwiftUI

struct ScanIssuesView: View {
    @Environment(\.dismiss) private var dismiss

    let issues: [String]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Form {
                Section {
                    ForEach(issues.indices, id: \.self) { index in
                        Text(issues[index])
                    }
                } header: {
                    Text("Scan Issues")
                } footer: {
                    if issues.contains(where: { $0.hasPrefix("Git inventory unavailable") }) {
                        Text(
                            "For protected folders, check StorageBar’s Files and Folders access in Privacy & Security.")
                    }
                }
            }
            .formStyle(.grouped)
            Divider()
            HStack {
                Spacer()
                Button("Done", action: dismiss.callAsFunction)
                    .keyboardShortcut(.defaultAction)
            }
            .padding(16)
        }
        .frame(width: 540, height: 300)
    }
}
