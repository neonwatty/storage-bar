import Foundation
import Synchronization
import Testing

@testable import StorageBar

struct ScannerProcessTests {
    @Test func deliversAWaitingEventBeforeTheSubprocessCanFinish() throws {
        let folder = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: folder) }
        let gate = folder.appending(component: "seen")
        let event =
            #"storagebar-scan {"runId":"62e73ce1-9a63-4b16-bc35-51042be07021","scanType":"manual","event":"waiting"}"#
        let script = """
            printf '%s\n' "$1" >&2
            for i in $(seq 1 80); do
              if [ -f "$2" ]; then printf '%s' '{"schemaVersion":2}'; exit 0; fi
              sleep 0.025
            done
            exit 1
            """
        let data = try ScannerProcess.run(
            URL(filePath: "/bin/sh"), arguments: ["-c", script, "fixture", event, gate.path], reportFolder: folder
        ) { diagnostic in
            if diagnostic.event == .waiting {
                try? Data().write(to: gate)
            }
        }
        #expect(data == Data(#"{"schemaVersion":2}"#.utf8))
    }

    @Test func drainsLargeStderrAndDeliversOnlyRecognizedEvents() throws {
        let folder = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: folder) }
        let runID = try #require(UUID(uuidString: "62e73ce1-9a63-4b16-bc35-51042be07021"))
        let errorFile = folder.appending(component: "stderr.txt")
        let padding = String(repeating: "x", count: 262_144)
        let event = """
            storagebar-scan {"runId":"\(runID)","scanType":"manual","event":"finished","outcome":"complete","scanMs":40}
            """
        let unrecognized = event.replacingOccurrences(of: "\"complete\"", with: "\"/private/fixture/secret\"")
        try Data("\(padding)\n\(unrecognized)\n\(event)\n".utf8).write(to: errorFile)
        let events = Mutex<[ScanDiagnostic]>([])
        let data = try ScannerProcess.run(
            URL(filePath: "/bin/sh"),
            arguments: ["-c", #"cat "$1" >&2; printf '%s' '{"schemaVersion":2}'"#, "fixture", errorFile.path],
            reportFolder: folder
        ) { diagnostic in
            events.withLock { $0.append(diagnostic) }
            ScanDiagnostic.record(diagnostic)
        }
        #expect(data == Data(#"{"schemaVersion":2}"#.utf8))
        let result = events.withLock { $0 }
        #expect(result.count == 1)
        #expect(result.first?.runId == runID)
        #expect(result.first?.event == .finished)
        #expect(result.first?.scanMs == 40)
    }
}
