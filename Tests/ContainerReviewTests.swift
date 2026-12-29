import Foundation
import Testing

@testable import StorageBar

@MainActor
struct ContainerReviewTests {
    private let base = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)
    private let engine = "test-engine"
    private let run = "storagebar-" + UUID().uuidString.lowercased()
    private let scan = Date(timeIntervalSince1970: Date.now.timeIntervalSince1970.rounded(.down) - 5)
    private let first = String(repeating: "a", count: 64)
    private let second = String(repeating: "b", count: 64)
    private var stop: String { String(scan.addingTimeInterval(-7 * 86_400).ISO8601Format().dropLast()) }

    private var pair: [[String: Any]] { [row(first), row(second)] }

    private func row(_ id: String) -> [String: Any] {
        let name = "/" + run + (id == first ? "-first" : "-second")
        let identity = [
            "name": name, "engineId": engine, "run": run, "image": "sha256:" + String(repeating: "d", count: 64),
            "fingerprint": String(repeating: "e", count: 64)
        ]
        return [
            "resource": "container", "target": id, "containerName": name, "containerIdentity": identity,
            "decision": "candidate", "action": "remove", "reasons": ["Disposable"],
            "estimatedBytes": NSNull(), "lastActivityAt": stop + ".002Z", "finishedAt": stop + ".002000000Z"
        ]
    }

    private func report(_ rows: [[String: Any]]) throws -> Data {
        let date = String(scan.ISO8601Format().dropLast()) + ".002Z"
        let data: [String: Any] = [
            "mode": "plan", "schemaVersion": 2, "observedAt": date, "entries": rows, "issues": [],
            "reviewPolicy": ["liveCodex": true, "configFingerprint": String(repeating: "f", count: 64)],
            "dockerHistory": ["engineId": engine, "observedAt": date],
            "activity": ["available": true], "disk": ["freeBytes": 1000]
        ]
        return try JSONSerialization.data(withJSONObject: data)
    }

    private func status() throws -> [String: Any] {
        let data = try Data(contentsOf: base.appending(component: "status.json"))
        let value = try JSONSerialization.jsonObject(with: data)
        return try #require(value as? [String: Any])
    }

    private func review(_ worker: Worker) -> CleanupPreview {
        let scanner = ProjectScanner(containers: true) { try await worker.exchange($0) }
        return CleanupPreview(routine: CacheRunner(base: base, scanner: scanner, routine: true, containers: true))
    }

    @Test func signedTestModeIsIndependentOfReportDataAndCannotApproveStopActions() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        var running = row(second)
        running["action"] = "stop"
        let data = try report([row(first), running])
        #expect(!WorkerPair.testingContainers)
        #expect(try SamplePlan(cacheReport: data, now: .now).candidates.isEmpty)
        let plan = try SamplePlan(cacheReport: data, now: .now, containers: true)
        let ordinary = CacheRunner(base: base, scanner: CacheRunnerTests.Scanner(plan), routine: true)
        #expect(try await ordinary.scan().plan == nil)
        let preview = review(Worker([data]))
        await preview.loadSample()
        #expect(preview.readOnlyItems.map(\.action) == ["stop"])
        #expect(preview.review?.targets.map(\.target) == [first])
        #expect(preview.included.first?.name == "/" + run + "-first")
        #expect(preview.included.first?.location == "Stopped 7 days before scan")
        #expect(preview.review?.targets.first?.proof["finishedAt"] == stop + ".002000000Z")
        let file = try status()
        #expect(file["schemaVersion"] as? Int == 5)
        let ready = try #require(file["candidates"] as? [[String: Any]])
        #expect(ready.count == 1)
        #expect(ready.first?["target"] as? String == first)
        #expect(ready.first?["estimatedBytes"] is NSNull)
        #expect(ready.first?["idleDays"] as? Int == 7)
        #expect(ready.first?["resource"] as? String == "container")
        #expect(ready.first?["containerIdentity"] == nil)
        #expect(ready.first?["name"] as? String == preview.included.first?.name)
        #expect((file["review"] as? [String: String])?["engine"] == engine)
    }

    @Test func malformedOrMixedEvidenceCannotBecomeASelection() throws {
        var corrupt: [[String: Any]] = [row(first), row(first), row(first), row(first)]
        corrupt[0]["finishedAt"] = stop + ".003Z"
        corrupt[1]["target"] = String(first.prefix(12))
        corrupt[2]["containerIdentity"] = nil
        corrupt[3]["containerName"] = "/other"
        for (key, bad) in [
            ("engineId", "changed"), ("image", second), ("run", "storagebar-" + UUID().uuidString.lowercased()),
            ("fingerprint", "bad")
        ] {
            var item = row(first)
            var proof = try #require(item["containerIdentity"] as? [String: String])
            proof[key] = bad
            item["containerIdentity"] = proof
            corrupt.append(item)
        }
        for item in corrupt {
            let data = try report([item, row(second)])
            #expect(throws: ApprovalDiagnostic.Reason.invalidTarget) {
                try SamplePlan(cacheReport: data, now: .now, containers: true)
            }
        }
    }

    @Test func passiveRefreshCannotCarryASelectionAcrossASubmillisecondChange() throws {
        var changed = row(first)
        changed["lastActivityAt"] = stop + ".001Z"
        changed["finishedAt"] = stop + ".001000001Z"
        let initial = try SamplePlan(cacheReport: report([changed, row(second)]), now: .now, containers: true)
        var refresh = DailyRefresh()
        refresh.rememberSelection(in: initial, including: initial.candidates.map(\.item), cachesOnly: [])
        changed["finishedAt"] = stop + ".001000002Z"
        let latest = try SamplePlan(cacheReport: report([changed, row(second)]), now: .now, containers: true)
        #expect(initial.candidates.map(\.item) == latest.candidates.map(\.item))
        let (skipped, scopes) = refresh.restore(in: latest, passive: true)
        #expect(skipped == ["container:remove:" + first])
        #expect(scopes.isEmpty)
    }

    @Test func changedStopAndVerifiedRemovalKeepSeparateOrderedOutcomes() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        var restarted = row(second)
        restarted["decision"] = "hold"
        restarted["reasons"] = ["Container stop changed since fixture setup"]
        restarted["containerIdentity"] = nil
        restarted["finishedAt"] = stop + ".002000001Z"
        let held = try report([restarted])
        let worker = try Worker([report(pair), held, held], statuses: ["removed", "held"])
        let preview = review(worker)
        await preview.loadSample()
        let approval = try #require(preview.review)
        #expect(approval.targets.map(\.target) == [first, second])
        await preview.clean(reviewed: approval, delay: .zero)
        #expect(await worker.batches == [approval.id, approval.id])
        #expect(await worker.selections == [[first, second], [first, second]])
        #expect(await worker.indices == [0, 1])
        let receipt = try #require(preview.selectedReceipt)
        #expect(receipt.summary == "1 removed · 1 held")
        #expect(receipt.results.map(\.item) == approval.items)
        #expect(preview.ready.isEmpty)
        #expect(preview.held.first?.item.location == "Stopped 6 days before scan")
        #expect(preview.held.first?.status == .held("Container stop changed since fixture setup"))
        let file = try status()
        let records = try #require(file["receipts"] as? [[String: Any]])
        let results = try #require(records.first?["results"] as? [[String: Any]])
        #expect(results.compactMap { $0["target"] as? String } == [first, second])
        #expect(results.compactMap { $0["status"] as? String } == ["removed", "held"])
        #expect(results.allSatisfy { $0["resource"] as? String == "container" })
        let reopened = review(worker)
        await reopened.loadSample()
        #expect(reopened.history.first?.results == receipt.results)
        await reopened.clean(reviewed: approval, delay: .zero)
        #expect(await worker.indices == [0, 1])
    }

    @Test func batchHoldWithoutAReasonDoesNotAttributeChangesToTheSkippedSibling() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let data = try report(pair)
        let worker = Worker([data, data, data], statuses: ["held", "held"])
        let preview = review(worker)
        await preview.loadSample()
        let approval = try #require(preview.review)
        await preview.clean(reviewed: approval, delay: .zero)
        let message = "Scan again to review this container"
        let reopened = review(worker)
        await reopened.loadSample()
        let receipt = try #require(reopened.history.first)
        #expect(receipt.results.map(\.status) == [.held(message), .held(message)])
        let records = try #require(try status()["receipts"] as? [[String: Any]])
        let results = try #require(records.first?["results"] as? [[String: Any]])
        #expect(results.compactMap { $0["target"] as? String } == [first, second])
        #expect(results.compactMap { $0["detail"] as? String } == [message, message])
    }

    @Test func skippedContainerCannotJoinAnApprovalOrConsumeTheNextOne() async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let worker = try Worker([report(pair), report([row(first)]), report([])], statuses: ["removed", "removed"])
        let preview = review(worker)
        await preview.loadSample()
        let obsolete = try #require(preview.review)
        preview.toggle(try #require(preview.ready.first))
        let approval = try #require(preview.review)
        await preview.clean(reviewed: obsolete, delay: .zero)
        #expect(await worker.indices.isEmpty)
        await preview.clean(reviewed: approval, delay: .zero)
        #expect(preview.selectedReceipt?.results.map(\.item.containerID) == [second])
        #expect(preview.included.map(\.containerID) == [first])
        await preview.clean(reviewed: approval, delay: .zero)
        #expect(await worker.selections == [[second]])
        let remaining = try #require(preview.review)
        await preview.clean(reviewed: remaining, delay: .zero)
        #expect(await worker.selections == [[second], [first]])
        #expect(await worker.indices == [0, 0])
        #expect(preview.history.map(\.id) == [remaining.id, approval.id])
    }

    @Test(arguments: ["offline", "unverified", "alreadyRemoved", "wrongTarget"])
    func ambiguousRepliesHaltTheBatchAndBlockOnlyTheUncertainID(failure: String) async throws {
        defer { try? FileManager.default.removeItem(at: base) }
        let data = try report(pair)
        let worker = Worker([data], statuses: [failure])
        let preview = review(worker)
        await preview.loadSample()
        let approval = try #require(preview.review)
        await preview.clean(reviewed: approval, delay: .zero)
        let receipt = try #require(preview.selectedReceipt)
        #expect(receipt.results.map(\.status.title) == ["Unverified", "Not run"])
        #expect(preview.latestScanWarning(for: receipt) == "Latest scan unavailable")
        #expect(preview.ready.isEmpty)
        #expect(await worker.indices == [0])
        let resumed = review(Worker([data]))
        await resumed.loadSample()
        #expect(resumed.ready.map(\.containerID) == [second])
        #expect(resumed.held.first?.item.containerID == first)
        #expect(resumed.history.first?.results == receipt.results)
    }

    private actor Worker {
        private var reports: [Data]
        private var statuses: [String]
        private var token = UUID().uuidString
        private(set) var selections = [[String]]()
        private(set) var batches = [UUID]()
        private(set) var indices = [Int]()

        init(_ reports: [Data], statuses: [String] = []) {
            self.reports = reports
            self.statuses = statuses
        }

        func exchange(_ request: ProjectScanner.Request) throws -> ProjectScanner.Reply {
            switch request.operation {
            case .savePolicy: throw WorkerWire.Failure.incompatible
            case .scan:
                guard !reports.isEmpty else { throw WorkerWire.Failure.disconnected }
                token = UUID().uuidString
                return ProjectScanner.Reply(
                    requestID: request.requestID, error: nil, report: reports.removeFirst(), token: token,
                    target: nil, status: nil)
            case .perform(let scan, let approval, let targets, let index):
                #expect(scan == token)
                selections.append(targets)
                batches.append(approval)
                indices.append(index)
                let status = try #require(statuses.first)
                statuses.removeFirst()
                if status == "offline" { throw WorkerWire.Failure.disconnected }
                return ProjectScanner.Reply(
                    requestID: request.requestID, error: nil, report: nil, token: nil,
                    target: status == "wrongTarget" ? targets.last : targets[index],
                    status: status == "wrongTarget" ? "removed" : status)
            }
        }
    }
}
