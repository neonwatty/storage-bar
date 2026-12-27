import Foundation

enum CleanupFixtures {
    static let idleDays = ["build": 12, "local": 18, "dependencies": 18, "checkout": 18, "smoke": 10, "image": 21]
    static let measuredGB = [
        "build": 7.9, "local": 2.9, "dependencies": 6.8, "checkout": 11.6, "smoke": 0.7, "image": 0.4
    ]

    static func yesterday() -> SampleReceiptRecord {
        SampleReceiptRecord(
            date: .now.addingTimeInterval(-86_400),
            results: [
                CleanupOutcome(
                    item: .init(id: "old-cache", name: ".next", location: "Beacon / archive", kind: .cache),
                    status: .removed)
            ],
            availableBefore: 40.3, availableAfter: 42.6)
    }

    static let ready: [CleanupItem] = [
        .init(id: "build", name: ".next", location: "Atlas / menu-polish", kind: .cache, gigabytes: 8.4),
        .init(id: "local", name: ".next-local", location: "Atlas / preview-18", kind: .cache, gigabytes: 3.1),
        .init(id: "dependencies", name: "node_modules", location: "Atlas / preview-18", kind: .cache, gigabytes: 6.9),
        .init(
            id: "checkout", name: "preview-18", location: "Atlas", kind: .worktree, gigabytes: 12.8,
            includes: ["local", "dependencies"]),
        .init(id: "smoke", name: "smoke-atlas-18", location: "OrbStack", kind: .container, gigabytes: 0.8),
        .init(id: "image", name: "atlas-web:pr-18", location: "OrbStack", kind: .image)
    ]

    static let held: [CleanupOutcome] = [
        .init(
            item: .init(id: "build-running", name: ".next", location: "Atlas / main", kind: .cache),
            status: .held("Build running")),
        .init(
            item: .init(id: "uncommitted", name: "feature-checkout", location: "Beacon", kind: .worktree),
            status: .held("Uncommitted changes")),
        .init(
            item: .init(id: "mounted", name: "database-dev", location: "OrbStack", kind: .container),
            status: .held("Mounted data")),
        .init(
            item: .init(id: "referenced", name: "web-worker:stable", location: "OrbStack", kind: .image),
            status: .held("Used by a stopped container"))
    ]
}
