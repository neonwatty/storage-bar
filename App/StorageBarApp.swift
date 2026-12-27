import SwiftUI

@main
struct StorageBarApp: App {
    @State private var preview = CleanupPreview()

    var body: some Scene {
        let indicator = MenuBarIndicator(eligibleCount: preview.ready.count)

        MenuBarExtra {
            PreviewMenu(preview: preview)
        } label: {
            Image(systemName: MenuBarIndicator.symbol)
                .overlay(alignment: .topTrailing) {
                    if indicator.showsBadge {
                        Circle()
                            .fill(PrototypePalette.apricot)
                            .frame(width: 5, height: 5)
                            .accessibilityHidden(true)
                    }
                }
                .accessibilityLabel(indicator.accessibilityLabel)
        }
        .menuBarExtraStyle(.menu)

        Window("Review Cleanup", id: "cleanup") {
            CleanupReview(preview: preview)
        }
        .defaultSize(width: 490, height: 420)
        .defaultLaunchBehavior(.presented)
    }
}
