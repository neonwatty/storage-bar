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
            let files = try datedFiles(in: folder)
            guard let latest = files.first else { throw ReportReadError.notFound }
            let daily = try decodeReport(at: latest)
            let complete =
                daily.complete
                ? daily
                : files.dropFirst().lazy
                    .compactMap { try? decodeReport(at: $0) }
                    .first(where: \.complete)
            return ReportSnapshot(
                daily: daily, lastCompleteDaily: complete, manual: manual,
                supportsManualScan: managed, dailyFailure: nil)
        } catch {
            let failure = (error as? ReportReadError)?.message ?? "Could not read the latest daily report."
            return ReportSnapshot(
                daily: nil, lastCompleteDaily: nil, manual: manual,
                supportsManualScan: managed, dailyFailure: failure)
        }
    }

    static func latestDailyFile(in folder: URL) throws -> URL {
        guard let latest = try datedFiles(in: folder).first else { throw ReportReadError.notFound }
        try validateReportFile(latest)
        return latest
    }

    private static let reportFileKeys: Set<URLResourceKey> = [.isRegularFileKey, .isSymbolicLinkKey]

    private static func datedFiles(in folder: URL) throws -> [URL] {
        let files = try FileManager.default.contentsOfDirectory(
            at: folder, includingPropertiesForKeys: Array(reportFileKeys), options: .skipsHiddenFiles)
        return
            files
            .filter { $0.lastPathComponent.wholeMatch(of: /[0-9]{4}-[0-9]{2}-[0-9]{2}\.json/) != nil }
            .sorted { $0.lastPathComponent > $1.lastPathComponent }
    }

    private static func decodeReport(at file: URL) throws -> DailyStorageReport {
        try validateReportFile(file)
        return try DailyStorageReport.decode(Data(contentsOf: file))
    }

    private static func validateReportFile(_ file: URL) throws {
        let traits = try file.resourceValues(forKeys: reportFileKeys)
        guard traits.isRegularFile == true && traits.isSymbolicLink != true else { throw ReportReadError.unsupported }
    }

    private static func readOnlyBookmark(for url: URL) throws -> Data {
        try url.bookmarkData(
            options: [.withSecurityScope, .securityScopeAllowOnlyReadAccess],
            includingResourceValuesForKeys: nil, relativeTo: nil)
    }
}
