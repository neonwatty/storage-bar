import Foundation

enum ReviewClock {
    static var now: Date {
        #if STORAGEBAR_ENGINE_TEST
            return imageClock?.now ?? Date.now.addingTimeInterval(TimeInterval(binding.offset) / 1000)
        #else
            return .now
        #endif
    }

    #if STORAGEBAR_ENGINE_TEST
        static var fixtureOffsetMilliseconds: Int { imageClock?.offsetMilliseconds ?? binding.offset }

        private static let binding: WorkerPair.Binding = {
            guard WorkerPair.testingContainers,
                let pair = try? WorkerPair.resolve(host: Bundle.main.bundleURL), pair.fixture,
                let binding = pair.permit?.binding
            else { exit(1) }
            return binding
        }()

        static let imageClock = binding.imageHistory == true ? ImageReviewClock(binding) : nil
    #else
        static var imageClock: ImageReviewClock? { nil }
    #endif
}

#if STORAGEBAR_ENGINE_TEST
    enum EngineRehearsal {
        @MainActor
        static func start() async {
            _ = ReviewClock.now
            guard CommandLine.arguments.dropFirst().first == "--check-test-scan" else {
                StorageBarApp.main()
                return
            }
            // Headless readback uses the exact same peer and decoder as Review.
            do {
                let worker = WorkerLink()
                let scanner = ProjectScanner.paired(worker)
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
