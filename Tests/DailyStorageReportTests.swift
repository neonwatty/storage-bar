import Foundation
import Testing

#if !STORAGEBAR_REPORT_TESTS
    @testable import StorageBar
#endif

struct DailyStorageReportTests {
    private let reportJSON = """
        {
          "mode": "plan", "schemaVersion": 2, "observedAt": "2026-12-27T16:30:05.575Z",
          "disk": {"freeBytes": 420000000000},
          "activity": {"available": true}, "issues": [],
          "entries": [
            {"resource":"worktree","action":"remove","decision":"candidate",
             "target":"/fixtures/checkout","reasons":[],"estimatedBytes":5000000000},
            {"resource":"generated-output","action":"remove","decision":"candidate",
             "target":"/fixtures/checkout/.next","reasons":[],"estimatedBytes":1000000000},
            {"resource":"generated-output","action":"remove","decision":"candidate",
             "target":"/fixtures/checkout-other/.next","reasons":[],"estimatedBytes":2000000000},
            {"resource":"container","action":"stop","decision":"candidate",
             "target":"fixture-running","reasons":[],"estimatedBytes":null},
            {"resource":"container","action":"remove","decision":"hold",
             "target":"fixture-held","reasons":["Mounted data"],"estimatedBytes":null},
            {"resource":"image","action":"remove","decision":"candidate",
             "target":"fixture-image","reasons":[],"estimatedBytes":null}
          ]
        }
        """

    @Test func holdsLegacyImageAndCountsCoveredCacheOnce() throws {
        let report = try DailyStorageReport.decode(Data(reportJSON.utf8))

        #expect(report.ready.map(\.target) == ["/fixtures/checkout", "/fixtures/checkout-other/.next"])
        #expect(report.held.map(\.target) == ["fixture-running", "fixture-held", "fixture-image"])
        #expect(report.held.first { $0.target == "fixture-held" }?.reason == "Mounted data")
        #expect(report.held.first?.reason?.contains("separate stop review") == true)
        #expect(report.held.last?.imageDetail == "Read only · Size unknown")
        #expect(report.held.last?.reason == "Image history needs verification.")
        #expect(report.disk?.freeBytes == 420_000_000_000)
    }

    @Test func staleFutureAndIncompleteReportsAreDistinguishable() throws {
        let report = try DailyStorageReport.decode(Data(reportJSON.utf8))
        let incomplete = reportJSON.replacingOccurrences(of: "\"available\": true", with: "\"available\": false")
        let partial = try DailyStorageReport.decode(Data(incomplete.utf8))

        #expect(report.complete)
        #expect(!partial.complete)
        #expect(report.isFresh(at: report.observedAt.addingTimeInterval(600)))
        #expect(!report.isFresh(at: report.observedAt.addingTimeInterval(86_401)))
        #expect(!report.isFresh(at: report.observedAt.addingTimeInterval(-1)))
    }

    @Test func refusesOtherTypesAndSchemas() {
        let wrongVersion = reportJSON.replacingOccurrences(of: "\"schemaVersion\": 2", with: "\"schemaVersion\": 1")
        let wrongMode = reportJSON.replacingOccurrences(of: "\"mode\": \"plan\"", with: "\"mode\": \"apply\"")

        #expect(throws: ReportReadError.unsupported) {
            try DailyStorageReport.decode(Data(wrongVersion.utf8))
        }
        #expect(throws: ReportReadError.unsupported) {
            try DailyStorageReport.decode(Data(wrongMode.utf8))
        }
    }

    @Test func latestReportReaderUsesDatedFilesAndDoesNotFallBackFromACorruptLatest() throws {
        let directory = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: directory) }

        try Data(reportJSON.utf8).write(to: directory.appending(component: "2026-12-27.json"))
        try Data("in progress".utf8).write(to: directory.appending(component: "2026-12-29.json.tmp"))
        let managed = directory.appending(component: "other")
        let readable = ReportFolder.readSnapshot(in: directory, managedFolder: managed)
        #expect(readable.report?.ready.count == 2)

        try Data("malformed".utf8).write(to: directory.appending(component: "2026-12-28.json"))
        let unreadable = ReportFolder.readSnapshot(in: directory, managedFolder: managed)
        #expect(unreadable.report == nil)
        #expect(unreadable.failure == "Could not read the latest daily report.")
    }
}
