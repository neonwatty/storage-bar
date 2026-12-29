import Foundation

/// Only the development executable supplies a process runner. Tests supply a synthetic registry.
struct FixtureStore: ScheduleStore {
    let job: FixtureJob
    let uid: uid_t
    let zone: () -> String
    let run: ([String]) throws -> FixtureRegistration
    var beforeLoad: ((DailyScanTime) throws -> Void)?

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

    func read() throws -> DailySchedule {
        try checkScanner()
        for name in ["home", "reports", "locks"] {
            try check(job.root + "/" + name, directory: true)
        }
        try check(job.root + "/config.json")
        try check(job.plist)
        guard try Data(contentsOf: URL(filePath: job.root + "/config.json")) == job.config else {
            throw ScheduleError.unverifiedJob
        }
        let time = try job.savedTime(in: Data(contentsOf: URL(filePath: job.plist)), systemZone: zone())
        return try DailySchedule(time: time, enabled: loaded(time))
    }

    func step(from previous: DailySchedule, to next: DailySchedule) throws {
        guard try read() == previous else { throw ScheduleError.stale }
        if previous.time != next.time {
            guard !previous.enabled, !next.enabled else { throw ScheduleError.unverifiedJob }
            try job.definition(next.time).write(to: URL(filePath: job.plist), options: .atomic)
            return
        }
        guard previous.enabled != next.enabled else { throw ScheduleError.unverifiedJob }
        if next.enabled { try beforeLoad?(next.time) }
        let command = next.enabled ? ["bootstrap", domain, job.plist] : ["bootout", service]
        guard try run(command).status == 0 else { throw ScheduleError.unverifiedJob }
    }

    private func loaded(_ time: DailyScanTime) throws -> Bool {
        try run(["print", service]).isLoaded(job, uid: uid, time: time)
    }

    private func checkScanner() throws {
        try check(job.root, directory: true)
        for path in ["Scanner", "Scanner/dist", "Scanner/dist/maintenance"] {
            try check(job.root + "/" + path, directory: true)
        }
        for path in ["node", "Scanner/daily.mjs", "Scanner/dist/maintenance/scan-lock.node"] {
            try check(job.root + "/" + path)
        }
    }

    private func check(_ path: String, directory: Bool = false) throws {
        var info = stat()
        guard lstat(path, &info) == 0, info.st_uid == uid, info.st_mode & 0o022 == 0,
            info.st_mode & S_IFMT == (directory ? S_IFDIR : S_IFREG),
            directory || info.st_nlink == 1
        else { throw ScheduleError.unverifiedJob }
    }
}
