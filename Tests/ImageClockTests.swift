import Foundation
import Testing

@testable import StorageBar

struct ImageClockTests {
    private let fixture = ImageFixture()
    private let day = 86_400_000
    private let wall = Date(timeIntervalSince1970: 1_800_000_000)

    @Test func onlyForwardFreshObservationsFromOneBindingCanAdvanceTheIsolatedClock() throws {
        #expect(ReviewClock.imageClock == nil)
        let clock = ImageReviewClock(fixture.binding)
        for offset in [0, 7 * day, 37 * day - 1, 37 * day, 45 * day] {
            let data = try fixture.report(.empty, wall: wall, offset: offset)
            let plan = try clock.plan(data, requested: wall, received: wall)
            #expect(Int((plan.report.observedAt.timeIntervalSince(wall) * 1000).rounded()) == offset)
            #expect(abs(clock.now.timeIntervalSinceNow - TimeInterval(offset) / 1000) < 1)
            #expect(throws: (any Error).self) { try clock.plan(data, requested: wall, received: wall) }
        }
        let later = wall.addingTimeInterval(90_000)
        let backward = try fixture.report(.empty, wall: later, offset: 44 * day)
        #expect(throws: (any Error).self) { try clock.plan(backward, requested: later, received: later) }
        let fresh = try fixture.report(.empty, wall: later, offset: 45 * day)
        _ = try clock.plan(fresh, requested: later, received: later)
        #expect(abs(ReviewClock.now.timeIntervalSinceNow) < 1)
    }

    @Test func failedOrForeignScansLeaveTheClockAtItsPreviousValue() throws {
        let clock = ImageReviewClock(fixture.binding)
        let stamp = wall.addingTimeInterval(1)
        let attempts = try [
            fixture.report(.empty, wall: wall, offset: -1),
            fixture.report(.empty, wall: wall, offset: 45 * day + 1),
            fixture.report(.empty, wall: wall, offset: day) { $0["fixtureFingerprint"] = "foreign" },
            fixture.report(.empty, wall: wall, offset: day) { $0["fixtureOffset"] = nil },
            fixture.report(.empty, wall: wall, offset: day) { $0["fixtureOffset"] = 0.5 },
            fixture.report(.empty, wall: wall, offset: day) { $0["issues"] = ["Incomplete"] },
            fixture.report(.empty, wall: stamp, offset: day),
            fixture.report(.empty, wall: wall.addingTimeInterval(-1), offset: day)
        ]
        for data in attempts {
            #expect(throws: (any Error).self) { try clock.plan(data, requested: wall, received: wall) }
            #expect(abs(clock.now.timeIntervalSinceNow) < 1)
        }
        let plain = WorkerPair.Binding(
            run: fixture.binding.run, fingerprint: fixture.binding.fingerprint, offset: 0, imageHistory: nil)
        #expect(plain.valid(images: false))
        #expect(!plain.valid(images: true))
        #expect(!fixture.binding.valid(images: false))
        let data = try fixture.report(.empty, wall: wall, offset: day)
        #expect(throws: (any Error).self) { try ImageReviewClock(plain).plan(data, requested: wall, received: wall) }
    }

    @Test func onlyAnAuthenticatedScanReplyCanReachTheClock() async throws {
        let clock = ImageReviewClock(fixture.binding)
        let scanner = ProjectScanner(containers: true, imageClock: clock) { _ in
            let data = try fixture.report(.empty, offset: day)
            return ProjectScanner.Reply(
                requestID: UUID(), error: nil, report: data, token: UUID().uuidString, target: nil, status: nil)
        }
        await #expect(throws: (any Error).self) { try await scanner.scan() }
        #expect(abs(clock.now.timeIntervalSinceNow) < 1)
    }

    @Test func reportCannotOptInOrSubstituteUnprovenImages() throws {
        let data = try fixture.report(.pair, wall: wall)
        #expect(try SamplePlan(cacheReport: data, now: wall, containers: true).candidates.isEmpty)
        let clock = ImageReviewClock(fixture.binding)
        let attempts: [String: Any] = [
            "engineId": "foreign", "fingerprint": "mismatch", "run": "not-the-run",
            "tags": [fixture.tags[0], fixture.tags[0]], "digests": ["invalid"], "layers": ["other"],
            "references": [fixture.container], "since": wall.ISO8601Format()
        ]
        for (key, replacement) in attempts {
            let altered = try fixture.report(.pair, wall: wall) { json in
                guard var rows = json["entries"] as? [[String: Any]],
                    var proof = rows[0]["imageIdentity"] as? [String: Any]
                else { return }
                proof[key] = replacement
                rows[0]["imageIdentity"] = proof
                json["entries"] = rows
            }
            #expect(throws: ApprovalDiagnostic.Reason.invalidTarget) {
                try clock.plan(altered, requested: wall, received: wall)
            }
        }
        let plan = try clock.plan(data, requested: wall, received: wall)
        #expect(plan.candidates.count == 2)
    }
}
