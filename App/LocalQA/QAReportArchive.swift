#if STORAGEBAR_LOCAL_QA || DEBUG
    import Foundation

    /// A private report and a read-only bookmark for testing upgrades. Never use a
    /// picker or adopt another folder when the saved report becomes unreadable.
    actor QAReportArchive {
        enum Result: String {
            case created = "Bookmark saved"
            case reopened = "Bookmark verified"
        }

        private let directory: URL
        private let report = Data(
            """
            {"mode":"plan","schemaVersion":2,"observedAt":"2026-12-27T16:30:05Z",
             "disk":{"freeBytes":42000000000},"activity":{"available":true},"issues":[],"entries":[]}
            """.utf8)

        init(base: URL = .applicationSupportDirectory) {
            directory = base.appending(path: "StorageBar QA Reports", directoryHint: .isDirectory)
        }

        func check() async throws -> Result {
            let files = FileManager.default
            let folder = directory.appending(path: "Daily", directoryHint: .isDirectory)
            let archive = directory.appending(path: "Daily.bookmark")
            let file = folder.appending(component: "2026-12-27.json")
            let first = !files.fileExists(atPath: directory.path)
            if first {
                try files.createDirectory(at: directory.deletingLastPathComponent(), withIntermediateDirectories: true)
                try files.createDirectory(at: directory, withIntermediateDirectories: false)
                try files.createDirectory(at: folder, withIntermediateDirectories: false)
                try report.write(to: file, options: .withoutOverwriting)
                let bookmark = try await ReportFolder.bookmark(for: folder)
                try bookmark.write(to: archive, options: .withoutOverwriting)
            }
            try verifyContents(folder, archive: archive, file: file)
            let data = try Data(contentsOf: archive)
            var stale = false
            let saved = try URL(
                resolvingBookmarkData: data, options: [.withSecurityScope, .withoutUI, .withoutMounting],
                relativeTo: nil, bookmarkDataIsStale: &stale)
            guard !stale, saved.standardizedFileURL.path == folder.standardizedFileURL.path else {
                throw ReportReadError.accessLost
            }
            let result = try await ReportFolder.read(data)
            guard result.renewedBookmark == nil, result.snapshot.report?.complete == true,
                result.snapshot.supportsManualScan == false
            else { throw ReportReadError.unsupported }
            return first ? .created : .reopened
        }

        private func verifyContents(_ folder: URL, archive: URL, file: URL) throws {
            let files = FileManager.default
            for path in [directory, folder, archive, file] {
                guard try path.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink == false else {
                    throw ReportReadError.accessLost
                }
            }
            guard try files.contentsOfDirectory(atPath: folder.path) == [file.lastPathComponent],
                try archive.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true,
                try file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true,
                try Data(contentsOf: file) == report
            else { throw ReportReadError.unsupported }
        }
    }
#endif
