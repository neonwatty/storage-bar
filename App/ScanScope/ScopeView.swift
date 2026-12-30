import SwiftUI
import UniformTypeIdentifiers

struct ScopeView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var document: ScopeDocument?
    @State private var draft = ScanScope()
    @State private var choice: ScanScope.Selection?
    @State private var choosing = false
    @State private var busy = false
    @State private var errorMessage: String?
    @State private var saved = false
    @State private var confirmingReload = false
    let store: ScopeStore
    private var practice: Bool { store.practice }

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider()
            if document != nil {
                Form {
                    projects
                    exclusions
                    otherSources
                }
                .formStyle(.grouped)
            } else if busy {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ContentUnavailableView("Scan Scope Unavailable", systemImage: "folder.badge.questionmark")
            }
            Divider()
            footer
        }
        .frame(minWidth: 540, minHeight: 490)
        .disabled(busy)
        .onAppear { reload() }
        .onChange(of: draft) { saved = false }
        .fileImporter(isPresented: $choosing, allowedContentTypes: [.folder], onCompletion: selected)
        .confirmationDialog("Discard your changes and reload?", isPresented: $confirmingReload) {
            Button("Discard and Reload", role: .destructive, action: reload)
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 5) {
            Label(practice ? "Scan Scope · QA Practice" : "Scan Scope", systemImage: "folder.badge.gearshape")
                .font(.title2.bold())
            Text(
                practice
                    ? "Try sample folders here. Saving affects only this practice window. Test Projects stay separate."
                    : "Applies to the next Scan Now and daily scan. Saving leaves existing reports and files in place."
            )
            .foregroundStyle(.secondary)
            .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(18)
    }

    private var projects: some View {
        Section {
            ForEach(draft.repositories, id: \.path.scanPathID) { project in
                VStack(alignment: .leading, spacing: 8) {
                    pathRow(project.path, symbol: "folder.fill", kind: "repository") {
                        draft.repositories.removeAll { $0.path.scanPathID == project.path.scanPathID }
                    }
                    VStack(alignment: .leading, spacing: 6) {
                        if project.worktreeRoots.isEmpty {
                            Text("No linked worktrees included.").foregroundStyle(.secondary)
                        }
                        ForEach(project.worktreeRoots, id: \.scanPathID) { root in
                            pathRow(root, symbol: "arrow.triangle.branch", kind: "worktree folder") {
                                guard
                                    let index = draft.repositories.firstIndex(where: {
                                        $0.path.scanPathID == project.path.scanPathID
                                    })
                                else { return }
                                draft.repositories[index].worktreeRoots.removeAll { $0.scanPathID == root.scanPathID }
                            }
                        }
                        addButton(.root(project.path))
                    }
                    .padding(.leading, 24)
                }
            }
            if draft.repositories.isEmpty { Text("No Git repositories included.").foregroundStyle(.secondary) }
            addButton(.repository)
        } header: {
            Text("Git repositories")
        } footer: {
            Text(
                "Choose trusted repositories, then add folders containing their linked worktrees. Git "
                    + "lists all checkouts. Only linked worktrees in the selected folders get a detailed scan."
            )
        }
    }

    private var exclusions: some View {
        Section {
            ForEach(draft.protectedPaths, id: \.scanPathID) { path in
                pathRow(path, symbol: "shield", kind: "protection") {
                    draft.protectedPaths.removeAll { $0.scanPathID == path.scanPathID }
                }
            }
            addButton(.protection)
        } header: {
            Text("Protected folders")
        } footer: {
            Text(
                "Protect a worktree or its parent to skip detailed inspection. Protecting a folder inside "
                    + "a worktree blocks cleanup there, but the scanner can still read the worktree. "
                    + "Codex recovery, CoreSimulator and Android virtual devices stay protected."
            )
        }
    }

    private var otherSources: some View {
        Section {
            Toggle("Include Docker inventory (OrbStack)", isOn: $draft.orbStack)
        } header: {
            Text("Other sources")
        } footer: {
            Text(
                "Scans also check disk space and may read open file paths and Codex activity. macOS may "
                    + "ask for access. The report bookmark only connects Daily Reports."
            )
        }
    }

    private func pathRow(_ path: String, symbol: String, kind: String, remove: @escaping () -> Void) -> some View {
        HStack {
            Image(systemName: symbol).foregroundStyle(.secondary).frame(width: 16)
            Text(verbatim: path).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
            Spacer()
            Button("Remove \(kind) \(path)", systemImage: "minus.circle", action: remove)
                .labelStyle(.iconOnly)
                .buttonStyle(.borderless)
                .help("Remove \(kind) from this list")
        }
    }

    @ViewBuilder
    private func addButton(_ selection: ScanScope.Selection) -> some View {
        if practice {
            Menu(selection.title) {
                ForEach(examples(selection), id: \.self) { example in
                    Button(example) { add(example, to: selection) }
                }
            }
            .fixedSize()
        } else {
            Button(selection.title) {
                choice = selection
                choosing = true
            }
        }
    }

    private func examples(_ selection: ScanScope.Selection) -> [String] {
        switch selection {
        case .repository: ["/Demo/Notes", "/Demo/Calendar", "/Demo/Reader"]
        case .root: ["/Demo/Branches", "/Demo/Experiments", "/Demo/Branches/Release"]
        case .protection: ["/Demo/Branches/Release", "/Demo/Experiments", "/Demo/Branches"]
        }
    }

    private var changed: Bool { document != nil && draft != document?.scope }

    private var footer: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let errorMessage {
                Label(errorMessage, systemImage: "exclamationmark.triangle")
                    .foregroundStyle(.red).fixedSize(horizontal: false, vertical: true)
            }
            HStack {
                Button("Reload") {
                    if changed { confirmingReload = true } else { reload() }
                }
                Spacer()
                if saved || changed {
                    Text(changed ? "Unsaved changes" : "Saved").foregroundStyle(.secondary)
                }
                Button(changed ? "Cancel" : "Close") { dismiss() }.keyboardShortcut(.cancelAction)
                Button(practice ? "Save Practice" : "Save Scope", action: save)
                    .keyboardShortcut(.defaultAction)
                    .disabled(!changed)
            }
        }
        .padding(16)
    }

    private func selected(_ result: Result<URL, any Error>) {
        guard let choice, !practice else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                let path = try await store.selectedPath(result.get(), for: choice)
                add(path, to: choice)
            } catch { errorMessage = error.localizedDescription }
        }
    }

    private func add(_ path: String, to selection: ScanScope.Selection) {
        do {
            try draft.add(path, to: selection, original: document?.scope)
            errorMessage = nil
        } catch { errorMessage = error.localizedDescription }
    }

    private func reload() {
        busy = true
        saved = false
        errorMessage = nil
        Task {
            defer { busy = false }
            do {
                let current = try await store.load()
                document = current
                draft = current.scope
            } catch {
                document = nil
                errorMessage = error.localizedDescription
            }
        }
    }

    private func save() {
        guard let document, changed else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                self.document = try await store.save(draft, replacing: document)
                saved = true
                errorMessage = nil
            } catch { errorMessage = error.localizedDescription }
        }
    }
}
