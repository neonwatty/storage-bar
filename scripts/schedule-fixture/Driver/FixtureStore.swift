import Foundation

/// Only the development executable supplies a process runner. Tests supply a synthetic registry.
struct FixtureStore: ScheduleStore {
    let job: FixtureJob
    let uid: uid_t
    let zone: () -> String
    let run: ([String]) throws -> FixtureRegistration
    var beforeLoad: ((DailyScanTime) throws -> Void)?
    var afterLoad: ((DailyScanTime) throws -> Void)?

    private var domain: String { "gui/\(uid)" }
    private var service: String { domain + "/" + job.label }

    func prepare(_ time: DailyScanTime) throws {
        guard zone() == DailySchedule.zone, try !loaded(time) else { throw ScheduleError.unverifiedJob }
        try checkScanner()
        for name in ["home", "reports", "locks"] {
            guard mkdir(job.root + "/" + name, 0o700) == 0 else { throw ScheduleError.unverifiedJob }
        }
        try job.config.write(to: URL(filePath: job.root + "/config.json"), options: .withoutOverwriting)
        try job.definition(time).write(to: URL(filePath: job.plist), options: .withoutOverwriting)
    }

    func read() throws -> DailySchedule { try observe().schedule }

    func observe() throws -> (schedule: DailySchedule, failed: Bool) {
        try checkScanner()
        for name in ["home", "reports", "locks"] {
            try check(job.root + "/" + name, directory: true, privateDirectory: true)
        }
        try check(job.root + "/config.json")
        try check(job.plist)
        guard try Data(contentsOf: URL(filePath: job.root + "/config.json")) == job.config else {
            throw ScheduleError.unverifiedJob
        }
        let time = try job.savedTime(in: Data(contentsOf: URL(filePath: job.plist)), systemZone: zone())
        let registration = try run(["print", service])
        let enabled = try registration.isLoaded(job, uid: uid, time: time)
        return (DailySchedule(time: time, enabled: enabled), enabled && registration.failed)
    }

    func step(from previous: DailySchedule, to next: DailySchedule) throws {
        guard try read() == previous else { throw ScheduleError.stale }
        if previous.time != next.time {
            guard !previous.enabled, !next.enabled else { throw ScheduleError.unverifiedJob }
            try job.definition(next.time).write(to: URL(filePath: job.plist), options: .atomic)
            return
        }
        guard previous.enabled != next.enabled else { throw ScheduleError.unverifiedJob }
        // Serialize registration changes with inventory publication. Recheck
        // the calendar under the same lock used by the copied daily scanner.
        let lock = try lockInventory()
        defer { close(lock) }
        guard try read() == previous else { throw ScheduleError.stale }
        if next.enabled { try beforeLoad?(next.time) }
        let command = next.enabled ? ["bootstrap", domain, job.plist] : ["bootout", service]
        guard try run(command).status == 0 else { throw ScheduleError.unverifiedJob }
        if next.enabled { try afterLoad?(next.time) }
    }

    private func lockInventory() throws -> Int32 {
        let path = job.root + "/locks/inventory.lock"
        let descriptor = open(path, O_CREAT | O_RDWR | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK, 0o600)
        guard descriptor >= 0 else { throw ScheduleError.unverifiedJob }
        var file = stat()
        guard fstat(descriptor, &file) == 0, file.st_mode & S_IFMT == S_IFREG,
            file.st_uid == uid, file.st_nlink == 1, file.st_mode & 0o777 == 0o600,
            flock(descriptor, LOCK_EX | LOCK_NB) == 0
        else {
            close(descriptor)
            throw ScheduleError.unverifiedJob
        }
        return descriptor
    }

    private func loaded(_ time: DailyScanTime) throws -> Bool {
        try run(["print", service]).isLoaded(job, uid: uid, time: time)
    }

    // Compiled imports of Scanner/daily.mjs, including the native inventory lock.
    static let scannerFiles =
        ["Scanner/daily.mjs"]
        + [
            "activity.js", "codex.js", "config.js", "daily.js", "dependencies.js", "docker-time.js", "docker.js",
            "entry.js", "git-inventory.js", "history-archive.js", "history.js", "identity.js", "model.js", "npm-tar.js",
            "report.js", "scan-lock.js", "scan-lock.node", "scan-run.js", "system.js", "worktree-plan.js",
            "worktree-scope.js"
        ].map { "Scanner/dist/maintenance/" + $0 }

    private func checkScanner() throws {
        try check(job.root, directory: true)
        for path in ["Scanner", "Scanner/dist", "Scanner/dist/maintenance"] {
            try check(job.root + "/" + path, directory: true)
        }
        for path in ["node"] + Self.scannerFiles {
            let file = job.root + "/" + path
            try check(file)
            guard access(file, path == "node" ? X_OK : R_OK) == 0 else { throw ScheduleError.unverifiedJob }
        }
    }

    private func check(_ path: String, directory: Bool = false, privateDirectory: Bool = false) throws {
        var info = stat()
        guard lstat(path, &info) == 0, info.st_uid == uid, info.st_mode & 0o022 == 0,
            info.st_mode & S_IFMT == (directory ? S_IFDIR : S_IFREG),
            !privateDirectory || info.st_mode & 0o777 == 0o700,
            directory || (info.st_nlink == 1 && info.st_size > 0)
        else { throw ScheduleError.unverifiedJob }
    }
}
