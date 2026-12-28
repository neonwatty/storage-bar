import Foundation

extension CleanupPreview {
    enum Page: String, CaseIterable, Identifiable {
        case review = "Review"
        case history = "History"
        case settings = "Settings"

        var id: Self { self }
    }

    enum Activity {
        case scanning
        case cleaning

        var label: String { self == .scanning ? "Scanning…" : "Cleaning…" }
    }

    func expireAfterReviewWindow() -> Task<Void, Never> {
        let interval = max(0, scannedAt.addingTimeInterval(86_400.01).timeIntervalSinceNow)
        return Task { [weak self] in
            do { try await Task.sleep(for: .seconds(interval)) } catch { return }
            self?.expireIfNeeded(at: .now)
        }
    }
}
