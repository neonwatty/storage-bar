import Foundation
import OSLog
import Security
import Synchronization
import Testing

@testable import StorageBar

struct WorkerLinkTests {
    private static let wrong = Data(repeating: 0, count: 20)

    @Test func normalAppsCannotStartTheRehearsal() throws {
        let fixture = "me.neonwatty.storagebar.fixtureworker" + String(repeating: "a", count: 32)
        #expect(WorkerPair.isRehearsal(fixture))
        for id in ["me.neonwatty.storagebar", fixture + ".cacheworker", "other." + fixture, fixture + "\n"] {
            #expect(!WorkerPair.isRehearsal(id))
        }
        #expect(throws: WorkerWire.Failure.unavailable) { try WorkerPair.resolve(host: Bundle.main.bundleURL) }
        #expect(throws: WorkerWire.Failure.unavailable) { try WorkerSignature.requirement(digest: Data()) }
    }

    @Test func incompatibleOrMalformedFramesDoNotStartAScanner() async {
        let service = WorkerEndpoint {
            Issue.record("An incompatible request must not start a scanner.")
            throw WorkerWire.Failure.unavailable
        }
        for (message, version) in [("{}", 0), ("{}\n{}", 1), ("", 1)] {
            let response: Data? = await withCheckedContinuation { continuation in
                service.exchange(Data(message.utf8), version: version) { data, _ in
                    continuation.resume(returning: data)
                }
            }
            #expect(response == nil)
        }
    }

    @Test func noPerformMayOpenAConnection() async {
        let link = WorkerLink {
            Issue.record("No prior scan")
            throw WorkerWire.Failure.unavailable
        }
        await #expect(throws: WorkerWire.Failure.disconnected) { try await link.exchange(perform) }
    }

    @Test func matchingPeersCanExchangeButLostReplyCannotReconnectAnApproval() async throws {
        let pin = try ownRequirement()
        try await withLink(host: pin, worker: pin) { link, starts in
            let request = ProjectScanner.Request(operation: .scan)
            let response = try await link.exchange(request)
            #expect(response.requestID == request.requestID)
            #expect(starts.withLock { $0 } == 1)
            // The synthetic service exits after its first response.
            await #expect(throws: (any Error).self) { try await link.exchange(perform) }
            await #expect(throws: WorkerWire.Failure.disconnected) { try await link.exchange(perform) }
            #expect(starts.withLock { $0 } == 1)
        }
    }

    @Test func firstScanAfterIdleDisconnectCreatesAFreshSession() async throws {
        let pin = try ownRequirement()
        let client = OSAllocatedUnfairLock(uncheckedState: NSXPCConnection?.none)
        let observe: @Sendable (NSXPCConnection) -> Void = { connection in
            client.withLockUnchecked { $0 = connection }
        }
        try await withLink(host: pin, worker: pin, observe: observe) { link, starts in
            _ = try await link.exchange(.init(operation: .scan))
            client.withLockUnchecked { $0?.invalidate() }
            let deadline = ContinuousClock.now.advanced(by: .seconds(2))
            while await link.isConnected && ContinuousClock.now < deadline {
                try await Task.sleep(for: .milliseconds(10))
            }
            #expect(await !link.isConnected)
            _ = try await link.exchange(.init(operation: .scan))
            #expect(starts.withLock { $0 } == 2)
        }
    }

    @Test func differentCallerCannotReachTheScanner() async throws {
        let wrong = try WorkerSignature.requirement(digest: Self.wrong)
        try await withLink(host: wrong, worker: ownRequirement()) { link, starts in
            await #expect(throws: (any Error).self) { try await link.exchange(.init(operation: .scan)) }
            #expect(starts.withLock { $0 } == 0)
        }
    }

    @Test func wrongWorkerCannotEstablishAReview() async throws {
        let wrong = try WorkerSignature.requirement(digest: Self.wrong)
        try await withLink(host: ownRequirement(), worker: wrong) { link, _ in
            await #expect(throws: (any Error).self) { try await link.exchange(.init(operation: .scan)) }
            await #expect(throws: WorkerWire.Failure.disconnected) { try await link.exchange(perform) }
        }
    }

    private var perform: ProjectScanner.Request {
        .init(operation: .perform(token: "old", id: UUID(), targets: ["/fixture/.next"], index: 0))
    }

    private func ownRequirement() throws -> String {
        var code: SecCode?
        var information: CFDictionary?
        let flags = SecCSFlags(rawValue: kSecCSSigningInformation)
        try #require(SecCodeCopySelf([], &code) == errSecSuccess)
        var binary: SecStaticCode?
        let running = try #require(code)
        try #require(SecCodeCopyStaticCode(running, [], &binary) == errSecSuccess)
        let current = try #require(binary)
        try #require(SecCodeCopySigningInformation(current, flags, &information) == errSecSuccess)
        let dictionary = try #require(information as? [String: Any])
        return try WorkerSignature.requirement(digest: #require(dictionary[kSecCodeInfoUnique as String] as? Data))
    }

    private func withLink(
        host: String, worker: String, observe: @escaping @Sendable (NSXPCConnection) -> Void = { _ in },
        body: (WorkerLink, borrowing Mutex<Int>) async throws -> Void
    ) async throws {
        let file = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)
        try Data(#"IFS= read -r line; printf '%s\n' "$line""#.utf8).write(to: file)
        defer { try? FileManager.default.removeItem(at: file) }
        let starts = Mutex(0)
        let delegate = WorkerListener(requirement: host) {
            starts.withLock { $0 += 1 }
            return try WorkerProcess(executable: URL(filePath: "/bin/sh"), script: file)
        }
        let listener = NSXPCListener.anonymous()
        listener.delegate = delegate
        listener.resume()
        defer {
            listener.invalidate()
            withExtendedLifetime(delegate) {}
        }
        let endpoint = listener.endpoint
        let link = WorkerLink(timeout: .seconds(5)) {
            let connection = WorkerClient.configure(NSXPCConnection(listenerEndpoint: endpoint), requirement: worker)
            observe(connection)
            return connection
        }
        try await body(link, starts)
    }
}
