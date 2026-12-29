import Security
import SwiftUI

@main
struct ScheduleRehearsal: App {
    @State private var model = makeModel()

    private static func makeModel() -> ScheduleSettingsModel {
        let connection = RehearsalConnection()
        return ScheduleSettingsModel { try await connection.exchange($0) }
    }

    var body: some Scene {
        Window("StorageBar Test Settings", id: "schedule") {
            Form {
                Section {
                    Text(
                        "This test scans a private folder. Your usual morning job and files stay unchanged.")
                }
                ScheduleSettings(model: model)
            }
            .formStyle(.grouped)
        }
        .defaultSize(width: 480, height: 540)
        .defaultLaunchBehavior(.presented)
    }
}

private actor RehearsalConnection {
    func exchange(_ edit: ScheduleEdit?) throws -> ScheduleReading {
        let bundle = Bundle.main
        guard let name = bundle.bundleIdentifier, let suffix = name.split(separator: ".").last,
            let id = UUID(uuidString: String(suffix))
        else { throw ScheduleError.unverifiedJob }
        let job = FixtureJob(id: id, sandboxed: false)
        guard name == "com.storagebar.fixture.settings." + id.uuidString.lowercased(),
            let path = realpath(bundle.bundleURL.path, nil)
        else { throw ScheduleError.unverifiedJob }
        defer { free(path) }
        guard String(cString: path) == job.root + "/StorageBar Schedule.app"
        else { throw ScheduleError.unverifiedJob }

        return try FixtureSession.withStore(for: job) { store in
            var code: SecStaticCode?
            let flags = SecCSFlags(rawValue: kSecCSStrictValidate)
            guard SecStaticCodeCreateWithPath(bundle.bundleURL as CFURL, [], &code) == errSecSuccess, let code,
                SecStaticCodeCheckValidity(code, flags, nil) == errSecSuccess,
                let resource = bundle.url(forResource: "FixtureSeal", withExtension: "json")
            else { throw ScheduleError.unverifiedJob }
            let driver = try FixtureSettingsDriver(store: store, seal: Data(contentsOf: resource), now: { .now })
            return try driver.exchange(edit)
        }
    }
}
