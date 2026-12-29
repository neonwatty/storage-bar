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

    var usesProjects: Bool { runner is CacheRunner }
    var hasSettings: Bool { !usesProjects || policy != nil }
    var isBusy: Bool { activity != nil || policy?.saving == true }

    var title: String {
        if isRoutine && ReviewClock.imageClock != nil { return "Docker Test" }
        if isRoutine && WorkerPair.testingContainers { return "Test Containers" }
        if isRoutine { return WorkerPair.testingRoutine ? "Test Projects" : "Caches" }
        if usesProjects { return "Test Projects" }
        return runner == nil ? "Sample Data" : "Test Caches"
    }

    var unavailableTitle: String {
        if isRoutine && ReviewClock.imageClock != nil { return "Docker review unavailable" }
        if isRoutine && WorkerPair.testingContainers { return "Container review unavailable" }
        if isRoutine { return "Cache review unavailable" }
        return runner == nil ? "Sample unavailable" : "Test caches unavailable"
    }

    var canIncludeAll: Bool {
        !isRoutine || ready.count < 2 || !ready.contains { $0.imageID != nil }
    }

    var initialExclusions: Set<CleanupItem.ID> {
        canIncludeAll ? [] : Set(ready.filter { $0.imageID != nil }.map(\.id))
    }

    func toggling(_ item: CleanupItem, skipping: Set<CleanupItem.ID>) -> Set<CleanupItem.ID> {
        guard skipping.contains(item.id) else { return skipping.union([item.id]) }
        if item.imageID != nil { return Set(ready.map(\.id)).subtracting([item.id]) }
        return skipping.subtracting([item.id]).union(initialExclusions)
    }

    var readOnlyItems: [ReportEntry] {
        guard isRoutine, canReview, let plan else { return [] }
        let reviewed = Set(plan.candidates.map(\.item.id) + plan.held.map(\.id))
        return plan.report.entries.filter { !reviewed.contains($0.id) }
    }

    func latestScanWarning(for receipt: SampleReceiptRecord) -> String? {
        guard isRoutine else { return nil }
        guard canReview, let plan else { return "Latest scan unavailable" }
        let paths = Set(plan.report.entries.map(\.target))
        if receipt.results.contains(where: {
            $0.status == .removed && $0.item.imageID.map(paths.contains) == true
        }) {
            return "A removed image ID appears in the latest scan."
        }
        if receipt.results.contains(where: {
            $0.status == .removed && $0.item.containerID.map(paths.contains) == true
        }) {
            return "A removed container ID appears in the latest scan."
        }
        let present = receipt.results.contains { outcome in
            guard outcome.status == .removed || outcome.status == .alreadyRemoved,
                let path = outcome.cachePath
            else { return false }
            return paths.contains(path)
        }
        return present ? "The latest scan lists a removed path again." : nil
    }

    func expireAfterReviewWindow() -> Task<Void, Never> {
        let interval = max(0, scannedAt.addingTimeInterval(86_400.01).timeIntervalSince(ReviewClock.now))
        return Task { [weak self] in
            do { try await Task.sleep(for: .seconds(interval)) } catch { return }
            self?.expireIfNeeded(at: ReviewClock.now)
        }
    }
}
