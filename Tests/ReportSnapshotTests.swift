import Foundation
import Testing

#if !STORAGEBAR_REPORT_TESTS
    @testable import StorageBar
#endif

struct ReportSnapshotTests {
    private let fixture = """
        {
          "mode": "plan", "schemaVersion": 2, "observedAt": "2026-12-27T16:30:05Z",
          "disk": {"freeBytes": 420000000000}, "activity": {"available": true},
          "issues": [], "entries": []
        }
        """

    @Test func incompleteDatedReportKeepsTheNewestCompleteCountsUntilRecovery() throws {
        let folder = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: folder) }

        let held = """
            {"resource":"container","action":"remove","decision":"hold","target":"fixture","reasons":[]}
            """
        let daily = fixture.replacingOccurrences(of: "\"entries\": []", with: "\"entries\": [\(held)]")
        try Data(daily.utf8).write(to: folder.appending(component: "2026-12-27.json"))
        try Data("unreadable".utf8).write(to: folder.appending(component: "2026-12-28.json"))
        let newer = daily.replacingOccurrences(of: "12-27", with: "12-29")
        let partial = newer.replacingOccurrences(of: "\"issues\": []", with: "\"issues\": [\"Fixture unavailable\"]")
        let newest = folder.appending(component: "2026-12-29.json")
        try Data(partial.utf8).write(to: newest)

        let snapshot = ReportFolder.readSnapshot(in: folder, managedFolder: folder)
        #expect(snapshot.latest?.issues == ["Fixture unavailable"])
        #expect(snapshot.report?.complete == true)
        #expect(snapshot.report?.held.count == 1)

        let recovered = fixture.replacingOccurrences(of: "12-27", with: "12-29")
        try Data(recovered.utf8).write(to: newest)
        let refreshed = ReportFolder.readSnapshot(in: folder, managedFolder: folder)
        #expect(refreshed.report?.observedAt == refreshed.latest?.observedAt)
        #expect(refreshed.report?.held.isEmpty == true)
    }

    @Test func prefersTheNewestObservationAndKeepsItDuringTheNextRun() throws {
        let folder = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: folder) }

        let dailyData = Data(fixture.utf8)
        let today = folder.appending(component: "2026-12-27.json")
        try dailyData.write(to: today)
        let manualData = Data(fixture.replacingOccurrences(of: "16:30:05", with: "17:15:00").utf8)
        let manual = try DailyStorageReport.decode(manualData)
        let statusFile = folder.appending(component: ScanPaths.statusFilename)
        try ManualScanStatus(state: .scanning, startedAt: manual.observedAt, reportData: manualData).save(statusFile)

        let managed = ReportFolder.readSnapshot(in: folder, managedFolder: folder)
        #expect(managed.manual?.state == .scanning)
        #expect(managed.report?.observedAt == manual.observedAt)
        #expect(managed.failure == nil)

        let chosen = ReportFolder.readSnapshot(in: folder, managedFolder: folder.appending(component: "other"))
        #expect(!chosen.supportsManualScan)
        #expect(chosen.manual == nil)
        #expect(chosen.report?.observedAt == managed.daily?.observedAt)

        try Data(fixture.replacingOccurrences(of: "16:30:05", with: "18:00:00").utf8).write(to: today)
        let newerDaily = ReportFolder.readSnapshot(in: folder, managedFolder: folder)
        #expect(newerDaily.report?.observedAt == newerDaily.daily?.observedAt)
    }
}
