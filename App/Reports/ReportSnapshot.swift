import Foundation

struct ReportSnapshot: Sendable {
    let daily: DailyStorageReport?
    let manual: ManualScanStatus?
    let supportsManualScan: Bool
    let dailyFailure: String?

    var report: DailyStorageReport? {
        switch (daily, manual?.report) {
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
