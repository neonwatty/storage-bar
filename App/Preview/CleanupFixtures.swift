import Foundation

enum CleanupFixtures {
    static let measuredGB = [
        "build": 7.9, "local": 2.9, "dependencies": 6.8, "checkout": 11.6, "smoke": 0.7, "image": 0.4
    ]

    static func yesterday() -> SampleReceiptRecord {
        SampleReceiptRecord(
            id: UUID(), date: .now.addingTimeInterval(-86_400),
            results: [
                CleanupOutcome(
                    item: .init(id: "old-cache", name: ".next", location: "Beacon / archive", kind: .cache),
                    status: .removed)
            ],
            space: .simulated(before: 40.3, after: 42.6))
    }
}
