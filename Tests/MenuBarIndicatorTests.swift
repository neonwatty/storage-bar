import AppKit
import Testing

@testable import StorageBar

struct MenuBarIndicatorTests {
    @Test func noOpportunitiesUsesNeutralIcon() {
        let indicator = MenuBarIndicator(eligibleCount: 0)
        #expect(!indicator.showsBadge)
        #expect(indicator.accessibilityLabel == "StorageBar")
    }

    @Test func eligibleOpportunitiesShowADotAndAnAccessibleCount() {
        let indicator = MenuBarIndicator(eligibleCount: 2)
        let single = MenuBarIndicator(eligibleCount: 1)
        #expect(indicator.showsBadge)
        #expect(single.showsBadge)
        #expect(NSImage(systemSymbolName: MenuBarIndicator.symbol, accessibilityDescription: nil) != nil)
        #expect(indicator.accessibilityLabel == "StorageBar, 2 cleanup opportunities")
        #expect(single.accessibilityLabel == "StorageBar, one cleanup opportunity")
    }
}
