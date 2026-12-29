import Foundation
import Synchronization

/// The signed image fixture starts at zero. Only a new scan from the paired
/// worker can advance it. Input plans, requests and environment have no setter.
final class ImageReviewClock: Sendable {
    #if STORAGEBAR_ENGINE_TEST || DEBUG
        private struct Stamp: Decodable {
            let fixtureOffset: Int
            let fixtureFingerprint: String
            let observedAt: String
        }

        private let binding: WorkerPair.Binding
        private let state = Mutex((offset: 0, observed: Date.distantPast))

        init(_ binding: WorkerPair.Binding) { self.binding = binding }

        var offsetMilliseconds: Int { state.withLock { $0.offset } }
        var now: Date { Date.now.addingTimeInterval(TimeInterval(offsetMilliseconds) / 1000) }
    #else
        private init() {}
    #endif

    func plan(_ data: Data, requested: Date, received: Date) throws -> SamplePlan {
        #if STORAGEBAR_ENGINE_TEST || DEBUG
            let stamp = try JSONDecoder().decode(Stamp.self, from: data)
            let time = try Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(stamp.observedAt)
            let offset = TimeInterval(stamp.fixtureOffset) / 1000
            guard binding.valid(images: true), binding.fingerprint == stamp.fixtureFingerprint,
                (0...3_888_000_000).contains(stamp.fixtureOffset),
                time >= requested.addingTimeInterval(offset - 0.001), time <= received.addingTimeInterval(offset)
            else { throw ReportReadError.unsupported }
            return try state.withLock { current in
                guard stamp.fixtureOffset >= current.offset, time > current.observed else {
                    throw ReportReadError.unsupported
                }
                let prior = current
                current = (stamp.fixtureOffset, time)
                do {
                    return try SamplePlan(
                        cacheReport: data, now: received.addingTimeInterval(offset), containers: true,
                        imageBinding: binding)
                } catch {
                    current = prior
                    throw error
                }
            }
        #else
            throw ReportReadError.unsupported
        #endif
    }
}
