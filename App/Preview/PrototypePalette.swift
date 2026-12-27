import AppKit
import SwiftUI

enum PrototypePalette {
    static let plum = Color(
        nsColor: NSColor(name: nil) { appearance in
            switch appearance.bestMatch(from: [.accessibilityHighContrastDarkAqua, .darkAqua, .aqua]) {
            case .accessibilityHighContrastDarkAqua: NSColor(srgbRed: 0.93, green: 0.81, blue: 0.99, alpha: 1)
            case .darkAqua: NSColor(srgbRed: 0.84, green: 0.70, blue: 0.96, alpha: 1)
            default: NSColor(srgbRed: 0.38, green: 0.26, blue: 0.49, alpha: 1)
            }
        }
    )

    static let apricot = Color(nsColor: .systemOrange)
}
