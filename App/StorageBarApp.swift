import AppKit
import SwiftUI

@main
struct StorageBarApp: App {
    var body: some Scene {
        let indicator = MenuBarIndicator(eligibleCount: 0)

        MenuBarExtra {
            VStack(alignment: .leading, spacing: 12) {
                Text("No storage report connected.")
                    .foregroundStyle(.secondary)
                Divider()
                Button("Quit StorageBar", action: quit)
                    .keyboardShortcut("q")
            }
            .padding(16)
            .frame(minWidth: 235)
        } label: {
            Image(systemName: MenuBarIndicator.symbol)
                .overlay(alignment: .topTrailing) {
                    if indicator.showsBadge {
                        Circle()
                            .frame(width: 5, height: 5)
                            .accessibilityHidden(true)
                    }
                }
                .accessibilityLabel(indicator.accessibilityLabel)
        }
        .menuBarExtraStyle(.window)
    }

    private func quit() {
        NSApplication.shared.terminate(nil)
    }
}
