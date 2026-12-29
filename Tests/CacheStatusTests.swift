import Foundation
import Testing

@testable import StorageBar

extension CacheRunnerTests {
    private var statusURL: URL { base.appending(component: "status.json") }

    private func readStatus() throws -> [String: Any] {
        let json = try JSONSerialization.jsonObject(with: Data(contentsOf: statusURL))
        return try #require(json as? [String: Any])
    }

    @Test func publishedObservationKeepsEachScannerMillisecond() throws {
        let parser = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
        let mismatches = try (0..<1000).filter { millisecond in
            let source = String(format: "2026-12-29T03:46:00.%03dZ", millisecond)
            return try CacheStatus.observationStamp(parser.parse(source)) != source
        }
        #expect(mismatches.count == 0)
    }

    @Test func projectionMatchesRoutineReviewAndHidesReadyBeforeDispatch() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let source = try plan()
        let runner = CacheRunner(base: base, scanner: Scanner(source), routine: true)
        let latest = try await runner.scan()
        let file = try readStatus()
        let info = try FileManager.default.attributesOfItem(atPath: statusURL.path)
        #expect(info[.posixPermissions] as? Int == 0o600)
        #expect(file["schemaVersion"] as? Int == 5)
        #expect(file["freeBytes"] as? Int64 == latest.space?.bytes)
        #expect(file["fixtureOffsetMilliseconds"] == nil)
        let review = try #require(file["review"] as? [String: String])
        #expect(
            review == [
                "observationID": source.report.observationID.uuidString, "policyFingerprint": source.fingerprint,
                "engine": source.engine
            ])
        let rows = try #require(file["candidates"] as? [[String: Any]])
        #expect(rows.allSatisfy { Set($0.keys) == ["resource", "target", "estimatedBytes", "idleDays"] })
        #expect(rows.allSatisfy { $0["resource"] as? String == "generated-output" })
        #expect(rows.compactMap { $0["target"] as? String } == source.candidates.map(\.target))
        #expect(rows.compactMap { $0["idleDays"] as? Int } == source.candidates.map(\.idleDays))
        #expect(
            rows.compactMap { $0["estimatedBytes"] as? Int64 } == source.report.entries.compactMap(\.estimatedBytes))
        let batch = approval(source, skipFirst: true)
        let receipt = try await runner.execute(batch, current: batch) {
            let pending = try? self.readStatus()
            #expect(pending?["observedAt"] is NSNull)
            #expect(pending?["review"] is NSNull)
            #expect((pending?["candidates"] as? [Any])?.isEmpty == true)
        } progress: { _ in
            batch.rules
        }
        let completed = try readStatus()
        #expect(completed["freeBytes"] is NSNull)
        let records = try #require(completed["receipts"] as? [[String: Any]])
        #expect(records.first?["id"] as? String == receipt.id.uuidString)
        let results = try #require(records.first?["results"] as? [[String: Any]])
        #expect(results.first?["status"] as? String == "removed")
        #expect(results.first?["target"] as? String == batch.targets.first?.target)
        #expect(results.first?["detail"] is NSNull)
    }

    @Test func interruptedBatchSurvivesFailedScanAndCannotReappearAsReady() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let source = try plan()
        let lost = CacheRunner(base: base, scanner: Scanner(source, disconnect: true), routine: true)
        _ = try await lost.scan()
        let batch = approval(source, skipFirst: true)
        _ = try await lost.execute(batch, current: batch) {
        } progress: { _ in
            batch.rules
        }
        _ = try await lost.scan()
        let offline = try readStatus()
        #expect(offline["observedAt"] is NSNull)
        #expect(offline["review"] is NSNull)
        #expect((offline["candidates"] as? [Any])?.isEmpty == true)
        let records = try #require(offline["receipts"] as? [[String: Any]])
        let results = try #require(records.first?["results"] as? [[String: Any]])
        #expect(results.first?["status"] as? String == "unverified")
        let reopened = CacheRunner(base: base, scanner: Scanner(source), routine: true)
        _ = try await reopened.scan()
        let latest = try readStatus()
        let held = try #require(latest["held"] as? [[String: String]])
        #expect(held.first?["target"] == batch.targets.first?.target)
        #expect(held.first?["reason"] == "Check previous attempt")
    }

    @Test func corruptJournalClearsPreviouslyPublishedOpportunities() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let runner = CacheRunner(base: base, scanner: Scanner(try plan()), routine: true)
        _ = try await runner.scan()
        try Data().write(to: base.appending(path: "Receipts/invalid.json"))
        await #expect(throws: (any Error).self) { try await runner.scan() }
        let stale = try readStatus()
        #expect(stale["observedAt"] is NSNull)
        #expect((stale["candidates"] as? [Any])?.isEmpty == true)
    }

    @Test func rehearsalNeverPublishesRoutineStatus() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let runner = CacheRunner(base: base, scanner: Scanner(try plan()), singleUse: true)
        _ = try await runner.scan()
        #expect(!FileManager.default.fileExists(atPath: statusURL.path))
    }
}
