#if STORAGEBAR_LOCAL_QA
    import SwiftUI

    struct QABookmarkCheck: View {
        @State private var status = "Check Bookmark"
        @State private var reading = false

        var body: some View {
            Button(status, systemImage: "bookmark", action: check)
                .disabled(reading)
                .help("Save or verify a read-only bookmark to a synthetic report inside the QA sandbox.")
        }

        private func check() {
            guard !reading else { return }
            reading = true
            Task {
                defer { reading = false }
                do {
                    status = try await QAReportArchive().check().rawValue
                } catch {
                    status = "Bookmark unavailable"
                }
            }
        }
    }
#endif
