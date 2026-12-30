#if STORAGEBAR_LOCAL_QA
    import SwiftUI

    struct QAControls: View {
        let workspace: ReviewWorkspace
        let reports: LiveStorageReports
        @Binding var appearance: QAAppearance

        var body: some View {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 12) {
                    Label("QA", systemImage: "testtube.2")
                        .font(.headline)
                    Picker("Source", selection: source) {
                        Text("Sample Data").tag(ReviewWorkspace.Source.sample)
                        Text("Test Projects").tag(ReviewWorkspace.Source.routine)
                    }
                    .labelsHidden()
                    .pickerStyle(.segmented)
                    .fixedSize()
                    .disabled(busy || workspace.active?.policy?.changed == true)
                    Spacer(minLength: 4)
                    Picker("Appearance", selection: $appearance) {
                        ForEach(QAAppearance.allCases, id: \.self) { choice in
                            Text(choice.rawValue).tag(choice)
                        }
                    }
                    .labelsHidden()
                    .fixedSize()
                    .help("Choose an appearance for this window only.")
                    Menu {
                        StorageMenu(workspace: workspace, reports: reports)
                    } label: {
                        Label {
                            Text("Menu")
                        } icon: {
                            Image(nsImage: indicator.image)
                        }
                    }
                    .fixedSize()
                    .accessibilityLabel("Menu · \(indicator.accessibilityLabel)")
                    .help("Try the same actions as the menu bar item.")
                }
                HStack {
                    Text(
                        workspace.source == .sample
                            ? "Simulation only. Cleanup and scheduling are examples."
                            : "Cleanup affects only the two disposable projects."
                    )
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    Spacer()
                    ScanScopeButton()
                    QABookmarkCheck().disabled(busy)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .tint(PrototypePalette.plum)
        }

        private var indicator: MenuBarIndicator {
            MenuBarIndicator(eligibleCount: workspace.eligibleCount(reportCount: 0))
        }

        private var busy: Bool { workspace.active?.isBusy == true }

        private var source: Binding<ReviewWorkspace.Source> {
            Binding(get: { workspace.source }, set: { workspace.show($0) })
        }
    }
#endif
