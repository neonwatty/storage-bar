import Foundation
import Testing

@testable import StorageBar

struct ImageReportTests {
    private let since = "2026-11-27T16:30:00.000Z"

    private func imageReport(_ decision: String, reason: String) throws -> Data {
        let image = "sha256:" + String(repeating: "a", count: 64)
        let row: [String: Any] = [
            "resource": "image", "action": "review", "decision": decision,
            "target": image, "reasons": [reason], "estimatedBytes": NSNull(), "lastActivityAt": NSNull()
        ]
        return try JSONSerialization.data(withJSONObject: [
            "mode": "plan", "schemaVersion": 2, "observedAt": "2026-12-27T16:30:00.000Z",
            "activity": ["available": true], "issues": [], "disk": ["freeBytes": 32_000_000],
            "entries": [row]
        ])
    }

    @Test func unreferencedIntervalIsVisibleWithoutCleanupAuthority() throws {
        let message = "Observed unreferenced since " + since
        let report = try DailyStorageReport.decode(imageReport("candidate", reason: message))
        let candidate = try #require(report.ready.first)
        #expect(report.held.isEmpty)
        #expect(!candidate.canRemove)
        #expect(candidate.reason == message)
        #expect(candidate.matches(since))
        #expect(candidate.imageDetail == "Read only · Size unknown")
        #expect(report.scope == "1 image")
        #expect(report.estimate == "1 unknown")
    }

    @Test func imageHoldWinsInEitherOrderAndOneIDCountsOnce() throws {
        let data = try imageReport("candidate", reason: "Observed unreferenced since " + since)
        var plan = try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        let candidate = try #require((plan["entries"] as? [[String: Any]])?.first)
        var held = candidate
        held["decision"] = "hold"
        held["reasons"] = ["Referenced by a container"]
        for entries in [[held, candidate], [candidate, held], [candidate, held, held]] {
            plan["entries"] = entries
            let report = try DailyStorageReport.decode(JSONSerialization.data(withJSONObject: plan))
            #expect(report.ready.isEmpty)
            #expect(report.scope.isEmpty)
            #expect(report.held.count == 1)
            #expect(report.held.first?.reason == "Referenced by a container")
            #expect(report.entries.count == entries.count)
        }
        plan["entries"] = [candidate, candidate]
        let duplicate = try DailyStorageReport.decode(JSONSerialization.data(withJSONObject: plan))
        #expect(duplicate.ready.count == 1)
        #expect(duplicate.held.isEmpty)
        #expect(duplicate.estimate == "1 unknown")
    }

    @Test func stoppedReferencesAndShortIntervalsStayHeld() throws {
        for reason in ["Referenced by a container", "Observed unreferenced since \(since), fewer than 30 days"] {
            let report = try DailyStorageReport.decode(imageReport("hold", reason: reason))
            #expect(report.ready.isEmpty)
            #expect(report.held.first?.reason == reason)
            #expect(report.held.first?.imageDetail == "Read only · Size unknown")
            #expect(report.held.first?.canRemove == false)
        }
    }
}
