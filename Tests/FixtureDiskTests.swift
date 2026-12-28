import Foundation
import Testing

@testable import StorageBar

struct FixtureDiskTests {
    private let files = FileManager.default
    private let activity = Date(timeIntervalSince1970: 1_735_689_600)

    @Test func eachCacheNeedsItsOwnIdentityAndFreshParent() throws {
        try withDisk { disk in
            let first = try disk.prepare(.build, lastActivity: activity)
            let second = try disk.prepare(.local, lastActivity: activity)
            #expect(throws: FixtureDisk.Conflict.self) { try disk.prepare(.build, lastActivity: .now) }
            #expect(throws: FixtureDisk.Conflict.self) { try disk.remove(.build, matching: second) }
            #expect(try disk.inspect(.build, matching: first) == first)
            let decoded = try JSONDecoder().decode(FixtureIdentity.self, from: JSONEncoder().encode(first))
            try disk.remove(.build, matching: decoded)
            #expect(try disk.inspect(.build, matching: first) == nil)
            #expect(!files.fileExists(atPath: disk.url(for: .build).path))
            #expect(try disk.inspect(.local, matching: second) == second)
            #expect(files.fileExists(atPath: disk.url(for: .local).path))
        }
    }

    @Test func replacedCacheWithSameActivitySurvives() throws {
        try withDisk { disk in
            let original = try disk.prepare(.build, lastActivity: activity)
            let cache = disk.url(for: .build)
            try files.moveItem(at: cache, to: disk.base.appending(component: "original"))
            try files.createDirectory(at: cache, withIntermediateDirectories: false)
            try files.setAttributes([.modificationDate: activity], ofItemAtPath: cache.path)
            let replacement = try #require(try disk.inspect(.build, matching: original))
            #expect(original.lastActivity == replacement.lastActivity)
            #expect(original != replacement)
            #expect(throws: FixtureDisk.Conflict.self) { try disk.remove(.build, matching: original) }
            #expect(files.fileExists(atPath: cache.path))
        }
    }

    @Test func activityAndUnexpectedContentsBlockRemoval() throws {
        try withDisk { disk in
            let original = try disk.prepare(.local, lastActivity: activity)
            let cache = disk.url(for: .local)
            try files.setAttributes([.modificationDate: Date.now], ofItemAtPath: cache.path)
            #expect(throws: FixtureDisk.Conflict.self) { try disk.remove(.local, matching: original) }
            let child = cache.appending(component: ".extra")
            try Data("keep".utf8).write(to: child)
            try files.setAttributes([.modificationDate: activity], ofItemAtPath: cache.path)
            #expect(throws: FixtureDisk.Conflict.self) { try disk.inspect(.local, matching: original) }
            #expect(throws: FixtureDisk.Conflict.self) { try disk.remove(.local, matching: original) }
            #expect(try Data(contentsOf: child) == Data("keep".utf8))
        }
    }

    @Test func symlinkAtEitherLevelCannotRedirectAnApproval() throws {
        try withDisk { disk in
            let original = try disk.prepare(.build, lastActivity: activity)
            let cache = disk.url(for: .build)
            let destination = disk.base.appending(component: "moved")
            try files.moveItem(at: cache, to: destination)
            try files.createSymbolicLink(at: cache, withDestinationURL: destination)
            #expect(throws: FixtureDisk.Conflict.self) { try disk.remove(.build, matching: original) }
            try files.removeItem(at: cache)
            try files.moveItem(at: destination, to: cache)
            let parent = cache.deletingLastPathComponent()
            try files.moveItem(at: parent, to: destination)
            try files.createSymbolicLink(at: parent, withDestinationURL: destination)
            #expect(throws: FixtureDisk.Conflict.self) { try disk.remove(.build, matching: original) }
            #expect(throws: FixtureDisk.Conflict.self) { try disk.inspect(.build, matching: original) }
            #expect(files.fileExists(atPath: destination.appending(component: ".next").path))
        }
    }

    @Test func unfinishedMoveOrMissingOrReplacedParentCannotProveAbsence() throws {
        try withDisk { disk in
            let original = try disk.prepare(.build, lastActivity: activity)
            let cache = disk.url(for: .build)
            let parent = cache.deletingLastPathComponent()
            try files.moveItem(at: cache, to: parent.appending(component: ".removing"))
            #expect(throws: FixtureDisk.Conflict.interrupted) { try disk.inspect(.build, matching: original) }
            try files.moveItem(at: parent, to: disk.base.appending(component: "moved"))
            #expect(throws: POSIXError.self) { try disk.inspect(.build, matching: original) }
            try files.createDirectory(at: parent, withIntermediateDirectories: false)
            #expect(throws: FixtureDisk.Conflict.changed) { try disk.inspect(.build, matching: original) }
        }
    }

    @Test func neverOverwritesPendingContents() throws {
        try withDisk { disk in
            let original = try disk.prepare(.build, lastActivity: activity)
            let cache = disk.url(for: .build)
            let pending = cache.deletingLastPathComponent().appending(component: ".removing")
            try files.createDirectory(at: pending, withIntermediateDirectories: false)
            #expect(throws: FixtureDisk.Conflict.interrupted) { try disk.remove(.build, matching: original) }
            #expect(files.fileExists(atPath: cache.path))
            #expect(files.fileExists(atPath: pending.path))
        }
    }

    @Test func readOnlyParentDeniesRemovalAndPreservesCache() throws {
        try withDisk { disk in
            let original = try disk.prepare(.build, lastActivity: activity)
            let parent = disk.url(for: .build).deletingLastPathComponent().path
            try files.setAttributes([.posixPermissions: 0o500], ofItemAtPath: parent)
            defer { try? files.setAttributes([.posixPermissions: 0o700], ofItemAtPath: parent) }
            #expect(throws: POSIXError.self) { try disk.remove(.build, matching: original) }
            #expect(try disk.inspect(.build, matching: original) == original)
        }
    }

    private func withDisk(_ body: (FixtureDisk) throws -> Void) throws {
        let folder = files.temporaryDirectory.appending(component: UUID().uuidString)
        try files.createDirectory(at: folder, withIntermediateDirectories: false)
        defer { try? files.removeItem(at: folder) }
        try body(FixtureDisk(base: folder, workspace: UUID()))
    }
}
