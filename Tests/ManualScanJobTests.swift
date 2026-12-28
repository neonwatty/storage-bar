import Foundation
import Testing

@testable import StorageBar

struct ManualScanJobTests {
    private static let started = Date(timeIntervalSince1970: 1_798_390_800)

    @Test func usesOnlyDatedHistoryAndJoinsAnActiveManualScan() throws {
        try withFolder { paths in
            let dated = paths.folder.appending(component: "2026-12-27.json")
            let baseline = try fixture(at: Self.started.addingTimeInterval(-3600))
            let result = try fixture(at: Self.started)
            try baseline.write(to: dated)

            let job = ManualScanJob(paths: paths)
            let disposition = try job.run(now: Self.started) { executable, arguments in
                #expect(executable == paths.planner)
                #expect(arguments == ["plan", "--json", "--previous", dated.path])
                #expect(try ManualScanStatus.read(paths.status).state == .scanning)
                let joined = try job.run(now: Self.started) { _, _ in
                    Issue.record("A joined request started a second planner")
                    return result
                }
                #expect(joined == .joined)
                return result
            }

            let saved = try ManualScanStatus.read(paths.status)
            #expect(disposition == .finished)
            #expect(saved.state == .finished)
            #expect(saved.report?.observedAt == Self.started)
            #expect(try Data(contentsOf: dated) == baseline)
            #expect(paths.arguments() == ["plan", "--json", "--previous", dated.path])
        }
    }

    @Test func malformedOrOldOutputKeepsThePreviousReport() throws {
        try withFolder { paths in
            let oldDate = Self.started.addingTimeInterval(-600)
            let old = try fixture(at: oldDate)
            try ManualScanStatus(state: .finished, startedAt: oldDate, reportData: old).save(paths.status)
            let job = ManualScanJob(paths: paths)

            for invalidOutput in [Data("malformed".utf8), old] {
                let result = try job.run(now: Self.started) { _, arguments in
                    #expect(arguments == ["plan", "--json"])
                    return invalidOutput
                }

                let saved = try ManualScanStatus.read(paths.status)
                #expect(result == .failed)
                #expect(saved.state == .failed)
                #expect(saved.report?.observedAt == oldDate)
            }
        }
    }

    @Test func publishesAnIncompleteInventoryAndThenRecovers() throws {
        try withFolder { paths in
            let job = ManualScanJob(paths: paths)
            let priorDate = Self.started.addingTimeInterval(-600)
            let prior = try fixture(at: priorDate)
            try ManualScanStatus(state: .finished, startedAt: priorDate, reportData: prior).save(paths.status)
            let partial = try fixture(at: Self.started, complete: false)

            let result = try job.run(now: Self.started) { _, _ in partial }

            #expect(result == .finished)
            let snapshot = ReportFolder.readSnapshot(in: paths.folder, managedFolder: paths.folder)
            #expect(snapshot.latest?.complete == false)
            #expect(snapshot.report?.observedAt == priorDate)

            let recoveredAt = Self.started.addingTimeInterval(600)
            let complete = try fixture(at: recoveredAt)
            let recovery = try job.run(now: recoveredAt) { _, _ in complete }
            let recovered = ReportFolder.readSnapshot(in: paths.folder, managedFolder: paths.folder)
            #expect(recovery == .finished)
            #expect(recovered.latest?.complete == true)
            #expect(recovered.report?.observedAt == recoveredAt)
        }
    }

    private func fixture(at date: Date, complete: Bool = true) throws -> Data {
        try JSONSerialization.data(withJSONObject: [
            "schemaVersion": 2,
            "mode": "plan",
            "observedAt": date.ISO8601Format(),
            "disk": complete ? ["freeBytes": 320_000_000_000] as Any : NSNull(),
            "activity": ["available": true],
            "entries": [],
            "issues": complete ? [] : ["Disk inventory unavailable"]
        ])
    }

    private func withFolder(_ work: (ScanPaths) throws -> Void) throws {
        let folder = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: folder) }
        try work(ScanPaths(folder: folder, planner: folder.appending(component: "fixture-planner")))
    }
}
