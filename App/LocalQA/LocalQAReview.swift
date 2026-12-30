#if STORAGEBAR_LOCAL_QA
    import SwiftUI

    struct LocalQAReview: View {
        let workspace: ReviewWorkspace
        let reports: LiveStorageReports
        @AppStorage("qaAppearance") private var appearance = QAAppearance.system
        @AppStorage("qaSampleClock") private var storedClock: Data?
        @State private var invalidClock = false

        var body: some View {
            if let preview = workspace.active {
                VStack(spacing: 0) {
                    QAControls(workspace: workspace, reports: reports, appearance: $appearance)
                    if invalidClock {
                        Text("Saved sample time unavailable. Showing the current simulation.")
                            .font(.callout)
                    }
                    Divider()
                    CleanupReview(preview: preview, showDailyReport: nil)
                        .id(workspace.source)
                }
                .frame(minWidth: 620, minHeight: 570)
                .preferredColorScheme(appearance.scheme)
                .onAppear(perform: restoreClock)
                .onChange(of: workspace.sample.schedule) { _, schedule in
                    do {
                        storedClock = try JSONEncoder().encode(schedule)
                        invalidClock = false
                    } catch {
                        invalidClock = true
                    }
                }
            } else {
                ContentUnavailableView("QA session unavailable", systemImage: "exclamationmark.triangle")
            }
        }

        private func restoreClock() {
            guard let storedClock else { return }
            do {
                workspace.sample.schedule = try JSONDecoder().decode(SampleSchedule.self, from: storedClock)
            } catch {
                invalidClock = true
            }
        }
    }
#endif
