import Foundation

enum ReviewClock {
    static var now: Date {
        #if STORAGEBAR_ENGINE_TEST
            return Date.now.addingTimeInterval(offset)
        #else
            return .now
        #endif
    }

    #if STORAGEBAR_ENGINE_TEST
        // Verified once from the same sealed file as the worker, before the
        // dedicated test process can open a window or send its first frame.
        static let offset: TimeInterval = {
            struct Binding: Decodable { let offset: Int }
            guard WorkerPair.testingRoutine,
                let pair = try? WorkerPair.resolve(host: Bundle.main.bundleURL), pair.fixture, pair.permit != nil,
                let bytes = try? Data(
                    contentsOf: pair.script.deletingLastPathComponent()
                        .deletingLastPathComponent().deletingLastPathComponent().appending(path: "test/binding.json")),
                let binding = try? JSONDecoder().decode(Binding.self, from: bytes),
                [0, 604_800_000].contains(binding.offset)
            else { exit(1) }
            return TimeInterval(binding.offset) / 1000
        }()
    #endif
}

#if STORAGEBAR_ENGINE_TEST
    @main
    enum EngineRehearsal {
        @MainActor
        static func main() async {
            _ = ReviewClock.offset
            guard CommandLine.arguments.dropFirst().first == "--check-test-scan" else {
                StorageBarApp.main()
                return
            }
            // Headless readback uses the exact same peer and decoder as Review.
            do {
                let worker = WorkerLink()
                let scanner = ProjectScanner { try await worker.exchange($0) }
                let plan = try await scanner.scan()
                guard plan.report.isFresh(at: ReviewClock.now) else { exit(1) }
                let stops = plan.report.entries.filter { $0.kind == .container }
                let images = plan.report.entries.filter { $0.kind == .image }
                let eligible = stops.filter(\.canRemove).count
                print(
                    "Verified scan. Containers \(stops.count), eligible \(eligible), images \(images.count)."
                )
            } catch {
                FileHandle.standardError.write(Data("Test scan unavailable.\n".utf8))
                exit(1)
            }
        }
    }
#endif
