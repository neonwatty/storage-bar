import Foundation

enum ReportFolder {
    static func bookmark(for url: URL) async throws -> Data {
        try await Task.detached(priority: .utility) {
            let active = url.startAccessingSecurityScopedResource()
            defer { if active { url.stopAccessingSecurityScopedResource() } }
            return try readOnlyBookmark(for: url)
        }.value
    }

    static func read(_ bookmark: Data) async throws -> (report: DailyStorageReport, renewedBookmark: Data?) {
        try await Task.detached(priority: .utility) {
            var stale = false
            let folder = try URL(
                resolvingBookmarkData: bookmark, options: [.withSecurityScope, .withoutUI],
                relativeTo: nil, bookmarkDataIsStale: &stale)
            guard folder.startAccessingSecurityScopedResource() else { throw ReportReadError.accessLost }
            defer { folder.stopAccessingSecurityScopedResource() }
            let report = try latestReport(in: folder)
            return (report, stale ? try readOnlyBookmark(for: folder) : nil)
        }.value
    }

    static func latestReport(in folder: URL) throws -> DailyStorageReport {
        let keys: Set<URLResourceKey> = [.isRegularFileKey, .isSymbolicLinkKey]
        let files = try FileManager.default.contentsOfDirectory(
            at: folder, includingPropertiesForKeys: Array(keys), options: .skipsHiddenFiles)
        let dailyFiles = files.filter { candidate in
            candidate.lastPathComponent.wholeMatch(of: /[0-9]{4}-[0-9]{2}-[0-9]{2}\.json/) != nil
        }
        guard let latest = dailyFiles.max(by: { $0.lastPathComponent < $1.lastPathComponent }) else {
            throw ReportReadError.notFound
        }
        let traits = try latest.resourceValues(forKeys: keys)
        guard traits.isRegularFile == true && traits.isSymbolicLink != true else {
            throw ReportReadError.unsupported
        }
        return try DailyStorageReport.decode(Data(contentsOf: latest))
    }

    private static func readOnlyBookmark(for url: URL) throws -> Data {
        try url.bookmarkData(
            options: [.withSecurityScope, .securityScopeAllowOnlyReadAccess],
            includingResourceValuesForKeys: nil, relativeTo: nil)
    }
}
