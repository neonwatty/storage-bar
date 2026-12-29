import Foundation

struct DailyStorageReport: Decodable, Sendable {
    struct Volume: Decodable, Sendable {
        let freeBytes: Int64
    }

    struct Activity: Decodable, Sendable {
        let available: Bool
    }

    private enum CodingKeys: String, CodingKey {
        case schemaVersion, mode, observedAt, disk, activity, issues, entries, confirmedPilotID
    }

    // Local provenance only. Even identical JSON read from another source is a new observation.
    let observationID = UUID()
    let schemaVersion: Int
    let mode: String
    let observedAt: Date
    let confirmedPilotID: UUID?
    let disk: Volume?
    let activity: Activity
    let issues: [String]
    let entries: [ReportEntry]

    var complete: Bool { issues.isEmpty && activity.available && disk != nil }

    // Mirror the scanner's hold precedence in the read-only projection.
    // Keep the original rows intact for consumers that bind evidence by index.
    private var reviewEntries: [ReportEntry] {
        var positions = [String: Int]()
        var rows = [ReportEntry]()
        for entry in entries {
            if entry.kind == .image {
                if let index = positions[entry.target] {
                    if rows[index].readyForReview && !entry.readyForReview {
                        rows[index] = entry
                    }
                    continue
                }
                positions[entry.target] = rows.count
            }
            rows.append(entry)
        }
        return rows
    }

    var ready: [ReportEntry] {
        let candidates = reviewEntries.filter(\.readyForReview)
        let worktrees = candidates.filter { $0.kind == .worktree && $0.target.hasPrefix("/") }
        return candidates.filter { candidate in
            guard candidate.kind == .cache else { return true }
            return !worktrees.contains { candidate.target.hasPrefix($0.target + "/") }
        }
    }

    var held: [ReportEntry] { reviewEntries.filter { !$0.readyForReview } }

    var scope: String {
        let counts = Dictionary(grouping: ready, by: \.kind).mapValues(\.count)
        return CleanupItem.Kind.allCases.compactMap { kind in
            counts[kind].map(kind.countLabel(_:))
        }
        .joined(separator: " · ")
    }

    var estimate: String {
        let rows = ready
        let sizes = rows.compactMap(\.estimatedBytes).filter { $0 >= 0 }
        let unknown = rows.count - sizes.count
        let total = sizes.reduce(0.0) { $0 + Double($1) / 1_000_000_000 }
        let amount = total.formatted(.number.precision(.fractionLength(1)))
        return [
            sizes.isEmpty ? nil : "≈\(amount) GB estimated",
            unknown == 0 ? nil : "\(unknown) unknown"
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
    }

    func isFresh(at now: Date) -> Bool {
        let age = now.timeIntervalSince(observedAt)
        return age >= 0 && age <= 86_400
    }

    static func decode(_ data: Data) throws -> Self {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let value = try decoder.singleValueContainer().decode(String.self)
            do {
                return try Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(value)
            } catch {
                return try Date.ISO8601FormatStyle().parse(value)
            }
        }
        let report = try decoder.decode(Self.self, from: data)
        guard report.mode == "plan", report.schemaVersion == 2, (report.disk?.freeBytes ?? 0) >= 0 else {
            throw ReportReadError.unsupported
        }
        return report
    }
}
