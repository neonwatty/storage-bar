import AppKit
import SwiftUI

@main
struct StorageBarScope: App {
    @NSApplicationDelegateAdaptor(EditorDelegate.self) private var delegate

    var body: some Scene {
        Window("Scan Scope", id: "scope") {
            if let home = AccountHome.directory {
                ScopeView(store: ScopeStore(home: home))
                    .onAppear { NSApp.activate() }
            } else {
                ContentUnavailableView("Account Home Unavailable", systemImage: "house")
            }
        }
        .defaultLaunchBehavior(.presented)
        .defaultSize(width: 630, height: 660)
    }
}

private final class EditorDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}
