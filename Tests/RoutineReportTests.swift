import Foundation
import Testing

@testable import StorageBar

struct RoutineReportTests {
    private func report(age: TimeInterval, complete: Bool = true) throws -> DailyStorageReport {
        let timestamp = Date.now.addingTimeInterval(-age).formatted(.iso8601)
        let payload = """
            {"mode":"plan","schemaVersion":2,"observedAt":"\(timestamp)",
             "disk":{"freeBytes":100},"activity":{"available":\(complete)},"issues":[],"entries":[]}
            """
        return try DailyStorageReport.decode(Data(payload.utf8))
    }

    @Test func onlyTheLatestFreshCompleteObservationCanPromptAWorkerScan() throws {
        let complete = try report(age: 120)
        let now = try report(age: 5)
        func date(_ latest: DailyStorageReport, failure: String? = nil) -> Date? {
            ReportSnapshot(
                daily: latest, lastCompleteDaily: complete, manual: nil,
                supportsManualScan: false, dailyFailure: failure
            ).refreshDate
        }
        #expect(date(now) == now.observedAt)
        #expect(date(now, failure: "Unreadable report") == nil)
        #expect(try date(report(age: 30, complete: false)) == nil)
        #expect(try date(report(age: 86_401)) == nil)
        #expect(try date(report(age: -30)) == nil)
    }
}
