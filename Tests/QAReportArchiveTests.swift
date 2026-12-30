#if DEBUG
    import Foundation
    import Testing

    @testable import StorageBar

    struct QAReportArchiveTests {
        @Test func missingBookmarkDoesNotCreateANewGrant() async throws {
            let root = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)
            let base = root.appending(component: "Support")
            defer { try? FileManager.default.removeItem(at: root) }
            let archive = base.appending(path: "StorageBar QA Reports/Daily.bookmark")
            #expect(try await QAReportArchive(base: base).check() == .created)
            try FileManager.default.removeItem(at: archive)
            await #expect(throws: (any Error).self) {
                try await QAReportArchive(base: base).check()
            }
            #expect(!FileManager.default.fileExists(atPath: archive.path))
        }

        @Test func reopensTheSameBookmarkAndRejectsChangedInput() async throws {
            let base = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)
            try FileManager.default.createDirectory(at: base, withIntermediateDirectories: false)
            defer { try? FileManager.default.removeItem(at: base) }
            let archive = base.appending(path: "StorageBar QA Reports/Daily.bookmark")
            let report = base.appending(path: "StorageBar QA Reports/Daily/2026-12-27.json")
            #expect(try await QAReportArchive(base: base).check() == .created)
            let original = try Data(contentsOf: archive)
            #expect(try await QAReportArchive(base: base).check() == .reopened)
            try Data("changed".utf8).write(to: report)
            await #expect(throws: ReportReadError.unsupported) {
                try await QAReportArchive(base: base).check()
            }
            #expect(try Data(contentsOf: archive) == original)
            #expect(try Data(contentsOf: report) == Data("changed".utf8))
        }
    }
#endif
