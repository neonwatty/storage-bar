import Foundation
import Testing

@testable import StorageBar

struct FixtureJournalTests {
    @Test func reopeningRestoresExactBatchesAndBlocksReplay() throws {
        let base = temporaryBase()
        defer { try? FileManager.default.removeItem(at: base) }
        var first = FixtureBatch.example()
        let second = FixtureBatch.example()
        do {
            let journal = try FixtureJournal(base: base)
            #expect(throws: (any Error).self) { try journal.update(first) }
            try journal.begin(first)
            first.completedAt = .now
            try journal.update(first)
            #expect(throws: (any Error).self) { try journal.update(first) }
            try journal.begin(second)
        }

        let reopened = try FixtureJournal(base: base)
        #expect(throws: (any Error).self) { try reopened.begin(first) }
        let receipts = try reopened.history()
        #expect(receipts.count == 2)
        #expect(receipts.contains(first))
        #expect(receipts.contains(second))
        #expect(receipts.map(\.date) == [first.date, second.date].sorted(by: >))
    }

    @Test func recoveryCannotOverlapAnActiveWriter() async throws {
        let base = temporaryBase()
        defer { try? FileManager.default.removeItem(at: base) }
        let journal = try FixtureJournal(base: base)
        await Task.yield()
        #expect(throws: (any Error).self) { _ = try FixtureJournal(base: base) }
        #expect(try journal.history().isEmpty)
    }

    @Test func partialWriteCannotMaskACorruptOrMismatchedBatch() throws {
        let base = temporaryBase()
        defer { try? FileManager.default.removeItem(at: base) }
        let journal = try FixtureJournal(base: base)
        let batch = FixtureBatch.example()
        try journal.begin(batch)
        let folder = base.appending(path: "Receipts")
        try Data().write(to: folder.appending(path: ".pending-" + UUID().uuidString))
        #expect(try journal.history() == [batch])
        let file = folder.appending(path: batch.id.uuidString + ".json")
        try Data("truncated".utf8).write(to: file)
        #expect(throws: (any Error).self) { _ = try journal.history() }
        #expect(throws: (any Error).self) { try journal.update(batch) }
        #expect(throws: (any Error).self) { try journal.begin(batch) }
        #expect(try Data(contentsOf: file) == Data("truncated".utf8))
        try JSONEncoder().encode(FixtureBatch.example()).write(to: file)
        #expect(throws: (any Error).self) { _ = try journal.history() }
    }

    @Test func aDetachedLockCannotAuthorizeFurtherChanges() throws {
        let base = temporaryBase()
        defer { try? FileManager.default.removeItem(at: base) }
        let journal = try FixtureJournal(base: base)
        let folder = base.appending(path: "Receipts")
        let moved = base.appending(path: "Moved")
        let batch = FixtureBatch.example()
        try journal.begin(batch)
        try FileManager.default.moveItem(at: folder, to: moved)
        try FileManager.default.createSymbolicLink(at: folder, withDestinationURL: moved)
        #expect(throws: (any Error).self) { _ = try FixtureJournal(base: base) }
        #expect(throws: (any Error).self) { _ = try journal.history() }
        #expect(throws: (any Error).self) { try journal.begin(.example()) }
        #expect(throws: (any Error).self) { try journal.update(batch) }
    }

    private func temporaryBase() -> URL {
        FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    }
}
