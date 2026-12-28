import SwiftUI

struct PilotReview: View {
    @Environment(\.dismiss) private var dismiss
    @State private var model = PilotReviewModel()

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Label("Review Cache", systemImage: "folder")
                    .font(.headline)
                Spacer()
                if WorkerPair.testingPilot {
                    Text("Test Projects").foregroundStyle(.secondary)
                }
            }
            .padding(16)
            Divider()
            content.frame(maxWidth: .infinity, maxHeight: .infinity)
            Divider()
            footer.padding(16)
        }
        .frame(width: 540, height: 420)
        .tint(PrototypePalette.plum)
        .interactiveDismissDisabled(model.phase == .removing)
        .task { await model.scan() }
    }

    @ViewBuilder
    private var content: some View {
        if let receipt = model.receipt {
            result(receipt)
        } else {
            switch model.phase {
            case .idle, .scanning:
                ProgressView("Checking caches…")
            case .removing:
                ProgressView("Rechecking and removing…")
            case .expired:
                ContentUnavailableView("Review expired", systemImage: "clock")
            case .unavailable:
                ContentUnavailableView("Cache review unavailable", systemImage: "exclamationmark.triangle")
            case .ready:
                if let selection = model.selection, let target = selection.targets.first {
                    confirmation(target, scannedAt: selection.scannedAt)
                } else if model.choices.isEmpty {
                    ContentUnavailableView("No eligible Next.js caches", systemImage: "checkmark.circle")
                } else {
                    choices
                }
            }
        }
    }

    private func result(_ receipt: PilotReceipt) -> some View {
        Form {
            Section("Cleanup Receipt") {
                if model.phase != .scanning {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(receipt.isHistorical ? "Saved result" : receipt.status.title)
                            .font(.title2.weight(.semibold))
                        if let detail = receipt.status.detail {
                            Text(detail).foregroundStyle(.secondary)
                        }
                    }
                }
                if let target = receipt.path {
                    path(target).textSelection(.enabled)
                }
                if let size = receipt.record.results.first?.item.gigabytes {
                    LabeledContent("Estimated size", value: CleanupItem.estimate(size))
                }
                LabeledContent("Attempted", value: receipt.record.date.formatted(date: .abbreviated, time: .shortened))
            }
        }
        .formStyle(.grouped)
    }

    private var choices: some View {
        List {
            Section("Choose one Next.js cache") {
                ForEach(model.choices, id: \.item.id) { target in
                    Button {
                        model.choose(target)
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 5) {
                                path(target.target)
                                Text("\(size(target)) estimated · \(target.idleDays) days idle")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                                .foregroundStyle(.tertiary)
                        }
                        .padding(.vertical, 5)
                        .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .listStyle(.inset)
    }

    private func confirmation(_ target: SamplePlan.Target, scannedAt: Date) -> some View {
        Form {
            Section("Folder to remove") {
                path(target.target).textSelection(.enabled)
                LabeledContent("Estimated size", value: size(target))
                LabeledContent("Idle", value: "\(target.idleDays) days")
                LabeledContent("Last activity", value: target.automated ? "Automated" : "Human or unknown")
                LabeledContent("Scanned", value: scannedAt.formatted(date: .abbreviated, time: .shortened))
            }
        }
        .formStyle(.grouped)
    }

    private func path(_ target: String) -> some View {
        Text(verbatim: target)
            .monospaced()
            .lineLimit(nil)
            .fixedSize(horizontal: false, vertical: true)
    }

    private func size(_ target: SamplePlan.Target) -> String {
        target.item.gigabytes.map(CleanupItem.estimate) ?? "Unknown"
    }

    @ViewBuilder
    private var footer: some View {
        if let selection = model.selection {
            TimelineView(.periodic(from: .now, by: 30)) { context in
                let fresh = selection.isFresh(at: context.date)
                VStack(spacing: 14) {
                    if fresh {
                        Text("Permanently deletes this folder and its contents.")
                    } else {
                        Text("Review expired")
                    }
                    HStack {
                        Button("Back", action: model.back)
                            .keyboardShortcut(.cancelAction)
                        Spacer()
                        if fresh {
                            Button("Remove Cache", role: .destructive) {
                                Task { await model.remove(selection) }
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(.red)
                        } else {
                            rescan
                        }
                    }
                }
            }
        } else {
            HStack {
                if model.receipt != nil {
                    rescanStatus
                } else if model.phase == .expired || model.phase == .unavailable || model.phase == .ready {
                    rescan
                }
                Spacer()
                Button("Done", action: dismiss.callAsFunction)
                    .keyboardShortcut(.cancelAction)
                    .disabled(model.phase == .removing)
            }
        }
    }

    private var rescan: some View {
        Button("Scan Again") { Task { await model.scan() } }
    }

    @ViewBuilder
    private var rescanStatus: some View {
        if model.phase == .scanning {
            ProgressView().controlSize(.small)
            Text("Scanning again…")
        } else if model.phase == .unavailable {
            Text("Rescan unavailable").foregroundStyle(.secondary)
            rescan
        } else if model.phase == .ready {
            if model.receipt?.isHistorical == true {
                Text("No new confirmation").foregroundStyle(.secondary)
            } else {
                Text("Rescanned").foregroundStyle(.secondary)
                if case .unverified = model.receipt?.status { rescan }
            }
        }
    }
}
