import AppKit

struct MenuBarIndicator {
    let eligibleCount: Int

    static let symbol = "internaldrive"

    var showsBadge: Bool { eligibleCount > 0 }

    @MainActor
    var image: NSImage {
        let size = NSSize(width: 19, height: 17)
        let configuration = NSImage.SymbolConfiguration(pointSize: 14, weight: .regular)
        let drive = NSImage(systemSymbolName: Self.symbol, accessibilityDescription: nil)?
            .withSymbolConfiguration(configuration)
        let badge = showsBadge
        let icon = NSImage(size: size, flipped: false) { _ in
            if let drive {
                let origin = NSPoint(x: (size.width - drive.size.width) / 2, y: (size.height - drive.size.height) / 2)
                drive.draw(at: origin, from: .zero, operation: .sourceOver, fraction: 1)
            }
            if badge {
                NSColor.black.setFill()
                NSBezierPath(ovalIn: NSRect(x: 14.5, y: 12.5, width: 4, height: 4)).fill()
            }
            return true
        }
        icon.isTemplate = true
        return icon
    }

    var accessibilityLabel: String {
        switch eligibleCount {
        case 1: "StorageBar, one cleanup opportunity"
        case 2...: "StorageBar, \(eligibleCount) cleanup opportunities"
        default: "StorageBar"
        }
    }
}
