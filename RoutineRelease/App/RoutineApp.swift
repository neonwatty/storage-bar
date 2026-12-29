import SwiftUI

@main
enum RoutineEntry {
    @MainActor
    static func main() async {
        let args = CommandLine.arguments.dropFirst()
        if args.isEmpty {
            RoutineApp.main()
            return
        }
        guard args.elementsEqual(["--check-routine-scan"]) else { exit(2) }
        do {
            let report = try await RoutineScan.read()
            print("Read-only scan \(report.observedAt.ISO8601Format()). Empty inventory. Cleanup disabled.")
        } catch {
            FileHandle.standardError.write(Data("Routine scan unavailable.\n".utf8))
            exit(1)
        }
    }
}

private struct RoutineApp: App {
    @Environment(\.openWindow) private var openWindow
    @State private var reports = RoutineReports()
    private let indicator = MenuBarIndicator(eligibleCount: 0)

    var body: some Scene {
        MenuBarExtra {
            Text("Private inventory · Read-only")
            ReportMenuActions(
                reports: reports, title: "Review Cleanup…", showWindow: showWindow, scanNow: reports.scanNow,
                reload: nil)
            Divider()
            Button("Quit StorageBar", action: quit)
                .keyboardShortcut("q")
        } label: {
            Image(nsImage: indicator.image)
                .accessibilityLabel(indicator.accessibilityLabel)
        }
        .menuBarExtraStyle(.menu)

        Window("Review Cleanup", id: "cleanup") {
            RoutineReview(reports: reports)
                .task { await reports.scan() }
        }
        .defaultSize(width: 520, height: 470)
        .defaultLaunchBehavior(.presented)
    }

    private func showWindow() {
        openWindow(id: "cleanup")
        NSApp.activate()
    }

    private func quit() { NSApp.terminate(nil) }
}
