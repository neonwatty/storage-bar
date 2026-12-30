#if STORAGEBAR_LOCAL_QA
    import SwiftUI

    struct LocalQAReview: View {
        let workspace: ReviewWorkspace
        @AppStorage("qaSampleClock") private var storedClock: Data?
        @State private var invalidClock = false

        var body: some View {
            if let preview = workspace.active {
                VStack(spacing: 0) {
                    HStack {
                        Label(
                            workspace.source == .sample
                                ? "QA · Simulation only" : "QA · Disposable projects only",
                            systemImage: "testtube.2"
                        )
                        .font(.headline)
                        Spacer()
                        Button(workspace.source == .sample ? "Test Projects" : "Try Sample") {
                            workspace.show(workspace.source == .sample ? .routine : .sample)
                        }
                        .disabled(preview.isBusy || preview.policy?.changed == true)
                        QABookmarkCheck().disabled(preview.isBusy)
                    }
                    .padding(10)
                    if invalidClock {
                        Text("Saved sample time unavailable. Showing the current simulation.")
                            .font(.callout)
                    }
                    Divider()
                    CleanupReview(preview: preview, showDailyReport: nil)
                        .id(workspace.source)
                }
                .frame(minWidth: 560, minHeight: 520)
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
