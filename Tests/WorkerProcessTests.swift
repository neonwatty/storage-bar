import Foundation
import Testing

@testable import StorageBar

struct WorkerProcessTests {
    private let request = Data(#"{"operation":"scan"}"#.utf8)

    @Test func reusesTheChildAndClosesInputOnDisconnect() throws {
        let script = #"""
            i=0
            while IFS= read -r line; do
              i=$((i+1))
              printf '{"count":%d,"body":%s}\n' "$i" "$line"
            done
            printf 'closed' > "$0.done"
            """#
        try withWorker(script) { worker, file in
            let first = try worker.exchange(request)
            let second = try worker.exchange(request)
            #expect(first == Data(#"{"count":1,"body":{"operation":"scan"}}"#.utf8))
            #expect(second == Data(#"{"count":2,"body":{"operation":"scan"}}"#.utf8))
            worker.close()
            worker.close()
            #expect(try Data(contentsOf: file.appendingPathExtension("done")) == Data("closed".utf8))
            #expect(throws: WorkerProcess.Failure.closed) { try worker.exchange(request) }
        }
    }

    @Test func movesMoreThanOnePipeBufferInBothDirections() throws {
        let large = Data(repeating: 97, count: 256 * 1_024)
        try withWorker(#"IFS= read -r line; printf '%s\n' "$line""#) { worker, _ in
            let reply = try worker.exchange(large)
            #expect(reply == large)
        }
    }

    @Test func rejectsExtraLinesAndRetiresTheSession() throws {
        let bad = [Data(), Data("{}\n{}".utf8), Data("{}\r".utf8), Data(repeating: 97, count: 524_289)]
        for message in bad {
            try withWorker(#"IFS= read -r line; printf '%s\n' "$line""#) { worker, _ in
                #expect(throws: WorkerProcess.Failure.invalidFrame) { try worker.exchange(message) }
                #expect(throws: WorkerProcess.Failure.closed) { try worker.exchange(request) }
            }
        }
    }

    @Test func truncatedAndMalformedRepliesAreNeverRetried() throws {
        for output in ["partial", "bad\\r\\n", "\\n"] {
            try withWorker("read -r line; printf '\(output)'") { worker, _ in
                #expect(throws: WorkerProcess.Failure.self) { try worker.exchange(request) }
                #expect(throws: WorkerProcess.Failure.closed) { try worker.exchange(request) }
            }
        }
    }

    @Test func stalledReadTimesOutEvenAfterPartialReply() throws {
        try withWorker("read -r line; printf 'partial'; read -r more", timeout: .milliseconds(250)) { worker, _ in
            #expect(throws: WorkerProcess.Failure.timeout) { try worker.exchange(request) }
            #expect(throws: WorkerProcess.Failure.closed) { try worker.exchange(request) }
        }
    }

    private func withWorker(
        _ script: String, timeout: Duration = .seconds(5), body: (WorkerProcess, URL) throws -> Void
    ) throws {
        let folder = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: folder) }
        let file = folder.appending(component: "fixture.sh")
        try Data(script.utf8).write(to: file)
        let worker = try WorkerProcess(executable: URL(filePath: "/bin/sh"), script: file, timeout: timeout)
        defer { worker.close() }
        try body(worker, file)
    }
}
