import Foundation

struct ReportSnapshot: Sendable {
    let daily: DailyStorageReport?
    let lastCompleteDaily: DailyStorageReport?
    let manual: ManualScanStatus?
    let supportsManualScan: Bool
    let dailyFailure: String?

    var report: DailyStorageReport? {
        guard let latest, !latest.complete else { return latest }
        return newest(lastCompleteDaily, manual?.lastCompleteReport) ?? latest
    }

    var latest: DailyStorageReport? { newest(daily, manual?.report) }

    // An older fallback report is still useful for inspection, but cannot signal a new scan.
    var refreshDate: Date? {
        guard failure == nil, let latest, latest.complete, latest.isFresh(at: .now) else { return nil }
        return latest.observedAt
    }

    private func newest(_ daily: DailyStorageReport?, _ manual: DailyStorageReport?) -> DailyStorageReport? {
        switch (daily, manual) {
        case (let daily?, let manual?): manual.observedAt > daily.observedAt ? manual : daily
        case (nil, let manual?): manual
        case (let daily?, nil): daily
        default: nil
        }
    }

    var failure: String? {
        if daily == nil && report != nil && dailyFailure == ReportReadError.notFound.message {
            return nil
        }
        return dailyFailure
    }
}
