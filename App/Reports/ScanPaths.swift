import Foundation

struct ScanPaths: Sendable {
    let folder: URL
    let planner: URL

    static var managed: Self {
        let files = FileManager.default
        let home = files.homeDirectory(forUser: NSUserName()) ?? files.homeDirectoryForCurrentUser
        return Self(
            folder: home.appending(
                path: ".local/state/engineering-managers/maintenance/daily", directoryHint: .isDirectory),
            planner: home.appending(path: ".local/bin/storage-maintenance"))
    }

    static let statusFilename = "storagebar-manual-scan.json"

    var status: URL { folder.appending(component: Self.statusFilename) }

    var lock: URL { folder.appending(component: ".storagebar-manual-scan.lock") }

    func arguments() -> [String] {
        let base = ["plan", "--json"]
        guard let dated = try? ReportFolder.latestDailyFile(in: folder),
            let data = try? Data(contentsOf: dated),
            (try? DailyStorageReport.decode(data))?.complete == true
        else { return base }
        return base + ["--previous", dated.path]
    }
}
