import Foundation
import Testing

@testable import StorageBar

extension FixtureBatch {
    static func example() -> Self {
        Self(
            id: UUID(), date: .now, workspace: UUID(), observationID: UUID(), scannedAt: .now, fingerprint: "example",
            rules: SampleRules(), before: nil, attempts: [])
    }
}

struct FixtureRunnerTests {
    private let files = FileManager.default
    private let base = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)

    private func workspace() throws -> FixtureWorkspace {
        try JSONDecoder().decode(FixtureWorkspace.self, from: Data(contentsOf: base.appending(path: "Workspace.json")))
    }

    private func directory(_ cache: FixtureCache) throws -> URL {
        try FixtureDisk(base: base, workspace: workspace().id).url(for: cache)
    }

    private func exists(_ cache: FixtureCache) throws -> Bool {
        try files.fileExists(atPath: directory(cache).path)
    }

    @MainActor
    private func load(_ runner: FixtureRunner) async throws -> CleanupPreview {
        let preview = CleanupPreview(fixtures: runner)
        await preview.loadSample()
        try #require(!preview.sampleUnavailable)
        return preview
    }

    @MainActor
    @Test func reviewOnlyExecutesTheSelectedCacheAndHistorySurvivesRelaunch() async throws {
        defer { try? files.removeItem(at: base) }
        let preview = try await load(FixtureRunner(base: base))
        #expect(preview.included.map(\.id) == ["build", "local"])
        preview.toggle(try #require(preview.included.last))
        let approval = try #require(preview.review)
        await preview.clean(reviewed: approval, delay: .zero)
        let receipt = try #require(preview.selectedReceipt)
        #expect(receipt.id == approval.id)
        #expect(receipt.results.map(\.status) == [.removed])
        #expect(try !exists(.build))
        #expect(try exists(.local))
        let batch = try #require(FixtureJournal(base: base).history().first)
        #expect(batch.before?.bytes != nil)
        #expect(batch.after?.bytes != nil)
        #expect(batch.attempts.map(\.target) == approval.targets)
        #expect(batch.rules == approval.rules)
        #expect(batch.attempts.first?.startedAt != nil)
        #expect(batch.attempts.first?.finishedAt != nil)

        let reopened = try await load(FixtureRunner(base: base))
        #expect(reopened.history.map(\.id) == [approval.id])
        #expect(reopened.history.first?.results == receipt.results)
        #expect(reopened.included.map(\.id) == ["local"])
        await reopened.clean(reviewed: approval, delay: .zero)
        #expect(reopened.selectedReceipt == nil)
        #expect(try exists(.local))
    }

    @MainActor
    @Test func replacementAndAlreadyGoneAreDistinctAndRemainSoAfterScan() async throws {
        defer { try? files.removeItem(at: base) }
        let preview = try await load(FixtureRunner(base: base))
        let old = try directory(.build)
        let stamp = try #require(workspace().identities[.build]?.lastActivity)
        try files.moveItem(at: old, to: base.appending(component: "original"))
        try files.createDirectory(at: old, withIntermediateDirectories: false)
        try files.setAttributes([.modificationDate: stamp], ofItemAtPath: old.path)
        try files.removeItem(at: directory(.local))
        await preview.clean(delay: .zero)
        #expect(preview.selectedReceipt?.results.map(\.status) == [.held("Fixture changed"), .alreadyRemoved])
        #expect(try exists(.build))
        #expect(try !exists(.local))
        await preview.scan(delay: .zero)
        #expect(preview.included.isEmpty)
        #expect(preview.held.map(\.id) == ["build"])
    }

    @MainActor
    @Test func recentActivityAndPermissionFailurePreserveBothDirectories() async throws {
        defer { try? files.removeItem(at: base) }
        let preview = try await load(FixtureRunner(base: base))
        try files.setAttributes([.modificationDate: Date.now], ofItemAtPath: directory(.build).path)
        let parent = try directory(.local).deletingLastPathComponent().path
        try files.setAttributes([.posixPermissions: 0o500], ofItemAtPath: parent)
        defer { try? files.setAttributes([.posixPermissions: 0o700], ofItemAtPath: parent) }
        await preview.clean(delay: .zero)
        let receipt = try #require(preview.selectedReceipt)
        #expect(receipt.results.map(\.status.title) == ["Held", "Failed"])
        #expect(receipt.results.first?.status.detail == "Idle 0 of 7 days")
        #expect(try exists(.build))
        #expect(try exists(.local))
    }

    @MainActor
    @Test func claimedSuccessWithoutAbsenceIsUnverified() async throws {
        defer { try? files.removeItem(at: base) }
        let preview = try await load(FixtureRunner(base: base, remove: { _, _, _ in }))
        await preview.clean(delay: .zero)
        let result = try #require(preview.selectedReceipt)
        #expect(result.summary == "2 unverified")
        #expect(try exists(.build))
        #expect(try exists(.local))
    }

    @MainActor
    @Test func cancellationAndChangedPolicyRequireNewApproval() async throws {
        defer { try? files.removeItem(at: base) }
        let runner = FixtureRunner(base: base)
        let preview = try await load(runner)
        let first = try #require(preview.review)
        let cancelled = try await runner.run(first, current: first) { _ in nil }
        #expect(cancelled.receipt.results.map(\.status) == [.notRun("Cancelled"), .notRun("Cancelled")])
        #expect(try exists(.build))
        #expect(try exists(.local))
        await preview.scan(delay: .zero)
        let second = try #require(preview.review)
        #expect(first.id != second.id)
        let mixed = try await runner.run(second, current: second) { index in
            index == 0 ? second.rules : SampleRules(caches: 30)
        }
        #expect(mixed.receipt.results.map(\.status) == [.removed, .held("Rules changed")])
        #expect(try !exists(.build))
        #expect(try exists(.local))
    }

    @MainActor
    @Test func interruptedAttemptIsReconciledOnceWithoutAttributingOrRetryingRemoval() async throws {
        defer { try? files.removeItem(at: base) }
        let preview = try await load(FixtureRunner(base: base))
        let approval = try #require(preview.review)
        var batch = try workspace().batch(approval, base: base)
        do {
            let journal = try FixtureJournal(base: base)
            try journal.begin(batch)
            batch.attempts[0].state = .started
            try journal.update(batch)
            try files.removeItem(at: directory(.build))
            // Abandon this writer after the effect, before it can verify or record the outcome.
        }

        let next = try await load(FixtureRunner(base: base))
        let receipt = try #require(next.history.first)
        #expect(receipt.results.map(\.status) == [.unverified("Absent after interruption"), .notRun("Interrupted")])
        let recovered = try #require(FixtureJournal(base: base).history().first)
        #expect(recovered.completedAt != nil)
        await next.scan(delay: .zero)
        #expect(try FixtureJournal(base: base).history() == [recovered])
        #expect(try exists(.local))
        await next.clean(reviewed: approval, delay: .zero)
        #expect(next.recorder.attempts.isEmpty)
        #expect(try exists(.local))
        await next.clean(delay: .zero)
        #expect(next.selectedReceipt?.results.map(\.status) == [.removed])
        #expect(next.history.count == 2)
        #expect(try !exists(.local))
    }
}

extension FixtureRunnerTests {
    @MainActor
    @Test func aBusyJournalRejectsBeforeConsumptionAndTheOldButtonExpires() async throws {
        defer { try? files.removeItem(at: base) }
        let preview = try await load(FixtureRunner(base: base))
        let original = try #require(preview.review)
        do {
            let other = try FixtureJournal(base: base)
            await preview.clean(delay: .zero)
            #expect(preview.sampleUnavailable)
            #expect(preview.recorder.attempts.isEmpty)
            #expect(try other.history().isEmpty)
        }
        await preview.scan(delay: .zero)
        await preview.clean(reviewed: original, delay: .zero)
        #expect(preview.recorder.attempts.isEmpty)
        #expect(try exists(.build))
        #expect(try exists(.local))
    }

    @MainActor
    @Test func missingInventoryLeavesHistoryReadableAndReviewUnavailable() async throws {
        defer { try? files.removeItem(at: base) }
        let preview = try await load(FixtureRunner(base: base))
        await preview.clean(delay: .zero)
        let receipt = try #require(preview.selectedReceipt)
        try files.removeItem(at: base.appending(path: "Workspace.json"))
        let reopened = CleanupPreview(fixtures: FixtureRunner(base: base))
        await reopened.loadSample()
        #expect(reopened.sampleUnavailable)
        #expect(reopened.review == nil)
        #expect(reopened.history.map(\.id) == [receipt.id])
        #expect(reopened.history.first?.results.map(\.status) == [.removed, .removed])
    }

    @Test func recheckingUsesElapsedDaysAndTheHumanMinimum() async throws {
        defer { try? files.removeItem(at: base) }
        let runner = FixtureRunner(base: base)
        let snapshot = try await runner.scan()
        let plan = try #require(snapshot.plan)
        let manifest = try workspace()
        for (cache, days) in [(FixtureCache.build, 13), (.local, 14)] {
            let activity = try #require(manifest.identities[cache]?.lastActivity)
            let rules = SampleRules(caches: 13)
            for offset in [-0.001, 0, 0.001] {
                let now = activity.addingTimeInterval(Double(days * 86_400) + offset)
                let scan = try manifest.scan(plan, base: base, now: now)
                let row = try #require(scan.candidates.first { $0.item.id == cache.rawValue })
                #expect((rules.hold(for: row, idleDays: row.idleDays) != nil) == (offset < 0))
            }
        }
    }

    @MainActor
    @Test func aCancellationAfterTheFirstEffectKeepsItsReceipt() async throws {
        defer { try? files.removeItem(at: base) }
        let runner = FixtureRunner(base: base)
        let preview = try await load(runner)
        let approval = try #require(preview.review)
        let batch = try await runner.run(approval, current: approval) { index in
            index == 0 ? approval.rules : nil
        }
        #expect(batch.receipt.results.map(\.status) == [.removed, .notRun("Cancelled")])
        #expect(try !exists(.build))
        #expect(try exists(.local))
        let next = try await load(FixtureRunner(base: base))
        #expect(next.history.first?.results == batch.receipt.results)
        #expect(next.included.map(\.id) == ["local"])
    }
}
