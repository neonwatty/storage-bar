import Darwin
import Foundation

struct ScanPaths: Sendable {
    let folder: URL
    let planner: URL

    static var managed: Self {
        let home = accountHome
        return Self(
            folder: home.appending(
                path: ".local/state/engineering-managers/maintenance/daily", directoryHint: .isDirectory),
            planner: home.appending(path: ".local/bin/storage-maintenance"))
    }

    static let statusFilename = "storagebar-manual-scan.json"

    var status: URL { folder.appending(component: Self.statusFilename) }

    var lock: URL { folder.appending(component: ".storagebar-manual-scan.lock") }

    private static var accountHome: URL {
        // FileManager can return the app container as home inside the sandbox.
        var account = passwd()
        var found: UnsafeMutablePointer<passwd>?
        let capacity = max(16_384, sysconf(_SC_GETPW_R_SIZE_MAX))
        var buffer = [CChar](repeating: 0, count: capacity)
        if getpwuid_r(getuid(), &account, &buffer, capacity, &found) == 0, found != nil, let home = account.pw_dir {
            return URL(fileURLWithPath: String(cString: home), isDirectory: true)
        }
        return FileManager.default.homeDirectoryForCurrentUser
    }

    func arguments() -> [String] {
        let base = ["plan", "--json"]
        guard let dated = try? ReportFolder.latestDailyFile(in: folder),
            let data = try? Data(contentsOf: dated),
            (try? DailyStorageReport.decode(data))?.complete == true
        else { return base }
        return base + ["--previous", dated.path]
    }
}
