import Foundation

enum ReportFolder {
    static func bookmark(for url: URL) async throws -> Data {
        try await Task.detached(priority: .utility) {
            let active = url.startAccessingSecurityScopedResource()
            defer { if active { url.stopAccessingSecurityScopedResource() } }
            return try readOnlyBookmark(for: url)
        }.value
    }

    static func read(_ bookmark: Data) async throws -> (snapshot: ReportSnapshot, renewedBookmark: Data?) {
        try await Task.detached(priority: .utility) {
            var stale = false
            let folder = try URL(
                resolvingBookmarkData: bookmark, options: [.withSecurityScope, .withoutUI],
                relativeTo: nil, bookmarkDataIsStale: &stale)
            guard folder.startAccessingSecurityScopedResource() else { throw ReportReadError.accessLost }
            defer { folder.stopAccessingSecurityScopedResource() }
            let snapshot = readSnapshot(in: folder, managedFolder: ScanPaths.managed.folder)
            return (snapshot, stale ? try readOnlyBookmark(for: folder) : nil)
        }.value
    }

    static func readSnapshot(in folder: URL, managedFolder: URL) -> ReportSnapshot {
        let managed = folder.standardizedFileURL.path == managedFolder.standardizedFileURL.path
        let manual: ManualScanStatus?
        if managed {
            manual = try? ManualScanStatus.read(folder.appending(component: ScanPaths.statusFilename))
        } else {
            manual = nil
        }
        do {
            let daily = try latestReport(in: folder)
            return ReportSnapshot(daily: daily, manual: manual, supportsManualScan: managed, dailyFailure: nil)
        } catch {
            let failure = (error as? ReportReadError)?.message ?? "Could not read the latest daily report."
            return ReportSnapshot(daily: nil, manual: manual, supportsManualScan: managed, dailyFailure: failure)
        }
    }

    static func latestReport(in folder: URL) throws -> DailyStorageReport {
        try DailyStorageReport.decode(Data(contentsOf: latestDailyFile(in: folder)))
    }

    static func latestDailyFile(in folder: URL) throws -> URL {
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
        return latest
    }

    private static func readOnlyBookmark(for url: URL) throws -> Data {
        try url.bookmarkData(
            options: [.withSecurityScope, .securityScopeAllowOnlyReadAccess],
            includingResourceValuesForKeys: nil, relativeTo: nil)
    }
}
