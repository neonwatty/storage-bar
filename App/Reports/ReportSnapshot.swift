import Foundation

struct ReportSnapshot: Sendable {
    let daily: DailyStorageReport?
    let manual: ManualScanStatus?
    let supportsManualScan: Bool
    let dailyFailure: String?

    var report: DailyStorageReport? {
        guard let latest, !latest.complete else { return latest }
        return newest(daily.flatMap { $0.complete ? $0 : nil }, manual?.lastCompleteReport) ?? latest
    }

    var latest: DailyStorageReport? { newest(daily, manual?.report) }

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
