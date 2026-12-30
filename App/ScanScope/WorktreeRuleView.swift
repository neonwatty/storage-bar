import SwiftUI

struct WorktreeRuleView<AddFolder: View>: View {
    @Binding var project: ScanScope.Project
    let store: ScopeStore
    let protections: [String]
    let addFolder: AddFolder

    @Environment(\.scenePhase) private var phase
    @State private var registrations: [String]?
    @State private var failure: String?
    @State private var expanded = true
    @State private var simulateNew = false
    @State private var refreshID = UUID()

    private var protectedRepository: Bool {
        protections.contains { ScanScope.includes($0, project.path) }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack {
                Picker("Include", selection: $project.worktreeMode) {
                    ForEach(ScanScope.Mode.allCases, id: \.self) { mode in
                        Text(mode.title).tag(mode)
                    }
                }
                .fixedSize()
                Spacer()
                if !protectedRepository {
                    Button("Refresh Worktrees", systemImage: "arrow.clockwise", action: refresh)
                        .labelStyle(.iconOnly)
                        .buttonStyle(.borderless)
                        .help("Refresh linked worktrees without discarding your edits")
                }
            }
            Text(project.worktreeMode.hint)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            if project.worktreeMode == .folders { folders }
            Divider()
            if protectedRepository {
                Text("This repository is protected. Remove it from the list to avoid an incomplete scan.")
            } else {
                discovery
            }
        }
        .padding(.leading, 24)
        .task(id: refreshID) { await discover() }
        .onChange(of: protectedRepository) { refresh() }
        .onChange(of: phase) { _, current in
            if current == .active { refresh() }
        }
    }

    private var folders: some View {
        VStack(alignment: .leading, spacing: 6) {
            if project.worktreeRoots.isEmpty {
                Text("Add a folder to include its linked worktrees.").foregroundStyle(.secondary)
            }
            ForEach(project.worktreeRoots, id: \.scanPathID) { root in
                removable(root, label: "worktree folder") {
                    project.worktreeRoots.removeAll { $0.scanPathID == root.scanPathID }
                }
            }
            addFolder
        }
    }

    @ViewBuilder
    private var discovery: some View {
        if let failure {
            Label(failure, systemImage: "exclamationmark.triangle")
            Button("Retry", action: refresh)
        } else if let registrations {
            DisclosureGroup(isExpanded: $expanded) {
                VStack(alignment: .leading, spacing: 7) {
                    ForEach(registrations, id: \.scanPathID) { path in
                        worktree(path)
                    }
                    rememberedPaths(registrations)
                }
            } label: {
                Text(summary(registrations)).font(.callout.weight(.medium))
                    .help(expanded ? "Hide linked worktrees" : "Show linked worktrees")
            }
            if store.practice {
                Button(simulateNew ? "Remove Sample Worktree" : "Simulate New Worktree") {
                    expanded = true
                    simulateNew.toggle()
                    refresh()
                }
                .controlSize(.small)
            }
        } else {
            ProgressView("Checking linked worktrees…").controlSize(.small)
        }
    }

    private func summary(_ paths: [String]) -> String {
        let included = paths.count { project.membership(of: $0, protections: protections) == .included }
        return "\(paths.count) discovered · \(included) included · \(paths.count - included) excluded"
    }

    private func worktree(_ path: String) -> some View {
        let state = project.membership(of: path, protections: protections)
        return HStack(alignment: .firstTextBaseline) {
            Toggle(
                isOn: Binding(
                    get: { state == .included },
                    set: { project.setIncluded($0, tree: path) })
            ) {
                Text(verbatim: path).fixedSize(horizontal: false, vertical: true)
            }
            .toggleStyle(.checkbox)
            .disabled(state == .protected || state == .outside)
            Spacer()
            Group {
                switch state {
                case .outside: Text("Outside folders")
                case .protected: Text("Protected")
                case .excluded: Text("Excluded")
                case .included, .unselected: EmptyView()
                }
            }
            .font(.caption)
            .foregroundStyle(.secondary)
        }
    }

    // Saved exceptions are keyed by path. Let the user forget one even after Git stops listing it.
    @ViewBuilder
    private func rememberedPaths(_ paths: [String]) -> some View {
        let current = Set(paths.map(\.scanPathID))
        let missing = project.excludedWorktrees.filter { !current.contains($0.scanPathID) }
        let selected = project.selectedWorktrees.filter { !current.contains($0.scanPathID) }
        if !missing.isEmpty || !selected.isEmpty {
            DisclosureGroup("Saved paths no longer registered") {
                ForEach(missing, id: \.scanPathID) { path in
                    removable(path, label: "exclusion") {
                        project.excludedWorktrees.removeAll { $0.scanPathID == path.scanPathID }
                    }
                }
                ForEach(selected, id: \.scanPathID) { path in
                    removable(path, label: "selection") {
                        project.selectedWorktrees.removeAll { $0.scanPathID == path.scanPathID }
                    }
                }
            }
        }
    }

    private func removable(_ path: String, label: String, action: @escaping () -> Void) -> some View {
        HStack {
            Text(verbatim: path).fixedSize(horizontal: false, vertical: true)
            Spacer()
            Button("Remove \(label) \(path)", systemImage: "minus.circle", action: action)
                .labelStyle(.iconOnly)
                .buttonStyle(.borderless)
                .help("Remove \(label) from this list")
        }
    }

    private func refresh() { refreshID = UUID() }

    private func discover() async {
        registrations = nil
        failure = nil
        guard !protectedRepository else { return }
        do {
            let paths = try await store.discover(project.path, simulateNew: simulateNew)
            guard !Task.isCancelled else { return }
            registrations = paths
        } catch {
            guard !Task.isCancelled else { return }
            failure = error.localizedDescription
        }
    }
}
