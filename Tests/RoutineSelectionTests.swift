import Foundation
import Testing

@testable import StorageBar

extension RoutineReviewTests {
    @Test func dependenciesNeedTheirOwnExactSelection() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(["local", "dependencies"]), inventory(["local"])])
        let preview = review(scanner)
        await preview.loadSample()
        let cache = try #require(preview.ready.first { $0.name == ".next-local" })
        let dependencies = try #require(preview.ready.first { $0.name == "node_modules" })
        preview.toggle(dependencies)
        let cacheOnly = try #require(preview.review)
        #expect(cacheOnly.items == [cache])
        preview.toggle(cache)
        preview.toggle(dependencies)
        let approved = try #require(preview.review)
        #expect(approved.items == [dependencies])
        await preview.clean(reviewed: cacheOnly, delay: .zero)
        #expect(await scanner.paths.isEmpty)
        await preview.clean(reviewed: approved, delay: .zero)
        #expect(await scanner.paths == ["/fixtures/Atlas/preview-18/node_modules"])
        #expect(preview.selectedReceipt?.results.map(\.item) == [dependencies])
        #expect(preview.ready == [cache])
        await preview.clean(reviewed: approved, delay: .zero)
        #expect(await scanner.paths.count == 1)
    }

    @Test func aSkippedFolderCannotReplaceTheOnlySelectedFolderOnRefresh() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(age: 120), inventory(["local"]), inventory([])])
        let routine = review(scanner)
        await routine.loadSample()
        let skipped = try #require(routine.ready.last)
        routine.toggle(skipped)
        let old = try #require(routine.review)
        #expect(old.items.map(\.name) == [".next"])
        routine.refreshForReport(at: .now.addingTimeInterval(-30))
        try await awaitScan(routine)
        #expect(routine.ready == [skipped])
        #expect(routine.included.isEmpty)
        let empty = try #require(routine.review)
        await routine.clean(reviewed: old, delay: .zero)
        await routine.clean(reviewed: empty, delay: .zero)
        #expect(await scanner.paths.isEmpty)
        routine.toggle(skipped)
        let current = try #require(routine.review)
        #expect(current.items == [skipped])
        await routine.clean(reviewed: current, delay: .zero)
        #expect(await scanner.paths == [current.targets[0].target])
    }

    @Test(arguments: [true, false])
    func passiveRefreshKeepsOnlyPreviouslyIncludedFolders(skipSecond: Bool) async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(age: 120), inventory(["build", "local", "third"])])
        let routine = review(scanner)
        await routine.loadSample()
        if skipSecond { routine.toggle(try #require(routine.ready.last)) }
        let old = try #require(routine.review)
        routine.refreshForReport(at: .now.addingTimeInterval(-30))
        try await awaitScan(routine)
        #expect(routine.ready.count == 3)
        #expect(routine.included == old.items)
        #expect(routine.review?.id != old.id)
        await routine.clean(reviewed: old, delay: .zero)
        #expect(await scanner.paths.isEmpty)
        routine.includeAll()
        #expect(routine.included == routine.ready)
    }

    @Test func replacementAtTheSamePathNeedsOptIn() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([inventory(["build"], age: 120), inventory(["replacement"])])
        let routine = review(scanner)
        await routine.loadSample()
        let old = try #require(routine.review)
        routine.refreshForReport(at: .now.addingTimeInterval(-30))
        try await awaitScan(routine)
        #expect(routine.ready == old.items)
        #expect(routine.included.isEmpty)
        await routine.clean(reviewed: old, delay: .zero)
        #expect(await scanner.paths.isEmpty)
    }

    @Test(arguments: [true, false])
    func emptyOrUnavailableScansDoNotForgetASkip(unavailable: Bool) async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let scanner = try Scanner([
            inventory(age: 120), inventory([], age: unavailable ? 86_401 : 60), inventory(["local"])
        ])
        let routine = review(scanner)
        await routine.loadSample()
        let skipped = try #require(routine.ready.last)
        routine.toggle(skipped)
        routine.refreshForReport(at: .now.addingTimeInterval(-90))
        try await awaitScan(routine)
        #expect(routine.sampleUnavailable == unavailable)
        routine.refreshForReport(at: .now.addingTimeInterval(-30))
        try await awaitScan(routine)
        #expect(routine.ready == [skipped])
        #expect(routine.included.isEmpty)
        #expect(await scanner.paths.isEmpty)
    }
}
