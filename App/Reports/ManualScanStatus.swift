import Foundation

struct ManualScanStatus: Codable, Sendable {
    enum State: String, Codable, Sendable {
        case scanning
        case finished
        case failed
    }

    let state: State
    let startedAt: Date
    let reportData: Data?
    var lastCompleteReportData: Data?

    var report: DailyStorageReport? {
        reportData.flatMap { try? DailyStorageReport.decode($0) }
    }

    var lastCompleteData: Data? { report?.complete == true ? reportData : lastCompleteReportData }

    var lastCompleteReport: DailyStorageReport? {
        lastCompleteData.flatMap { try? DailyStorageReport.decode($0) }
    }

    static func read(_ url: URL) throws -> Self {
        try JSONDecoder().decode(Self.self, from: Data(contentsOf: url))
    }

    func save(_ url: URL) throws {
        try JSONEncoder().encode(self).write(to: url, options: .atomic)
    }
}
