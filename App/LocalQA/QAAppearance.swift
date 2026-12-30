#if STORAGEBAR_LOCAL_QA
    import SwiftUI

    enum QAAppearance: String, CaseIterable {
        case system = "System"
        case light = "Light"
        case dark = "Dark"

        var scheme: ColorScheme? {
            switch self {
            case .system: nil
            case .light: .light
            case .dark: .dark
            }
        }
    }
#endif
