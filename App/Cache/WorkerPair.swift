import Foundation

/// Rehearsals have their own app identities. The pilot additionally requires
/// a signed opt-in and a separately registered app, worker and Node runtime.
struct WorkerPair: Sendable {
    let service: String
    let hostRequirement: String
    let workerRequirement: String
    let executable: URL
    let script: URL
    let permit: PilotPermit?
    let fixture: Bool

    struct Binding: Decodable, Sendable {
        let run: String
        let fingerprint: String
        let offset: Int
        let imageHistory: Bool?

        func valid(images: Bool) -> Bool {
            guard fingerprint.wholeMatch(of: /[a-f0-9]{64}/) != nil,
                let uuid = UUID(uuidString: String(run.dropFirst("storagebar-".count))),
                run == "storagebar-" + uuid.uuidString.lowercased()
            else { return false }
            if images { return imageHistory == true && offset == 0 }
            return imageHistory == nil && [0, 604_800_000].contains(offset)
        }
    }

    private static func sealedBinding(_ bundle: Bundle, script: URL) throws -> Binding? {
        #if STORAGEBAR_ENGINE_TEST
            guard containerTest(bundle) else { throw WorkerWire.Failure.unavailable }
            let file = script.deletingLastPathComponent().deletingLastPathComponent()
                .deletingLastPathComponent().appending(path: "test/binding.json")
            let sealed = try JSONDecoder().decode(Binding.self, from: Data(contentsOf: file))
            let images = bundle.object(forInfoDictionaryKey: "StorageBarImageTest") as? Bool == true
            guard sealed.valid(images: images) else { throw WorkerWire.Failure.unavailable }
            return sealed
        #else
            return nil
        #endif
    }

    static var testingPilot: Bool { isFixture(Bundle.main.bundleIdentifier ?? "") }

    static var pilotAvailable: Bool {
        !batches(.main) && pilotDirectory(for: .main) != nil
    }

    static var routineAvailable: Bool {
        batches(.main) && pilotDirectory(for: .main) != nil
    }

    static var testingRoutine: Bool {
        routineAvailable && isFixture(Bundle.main.bundleIdentifier ?? "")
    }

    static var testingWorktrees: Bool { worktreeTest(.main) }

    static var testingContainers: Bool { testingRoutine && containerTest(.main) }

    static var testingPolicy: Bool { testingRoutine && policyTest(.main) }

    private static func policyTest(_ bundle: Bundle) -> Bool {
        isFixture(bundle.bundleIdentifier ?? "") && batches(bundle)
            && !worktreeTest(bundle)
            && bundle.object(forInfoDictionaryKey: "StorageBarContainerTest") as? Bool != true
            && bundle.object(forInfoDictionaryKey: "StorageBarImageTest") as? Bool != true
            && bundle.object(forInfoDictionaryKey: "StorageBarPolicyTest") as? Bool == true
    }

    private static func containerTest(_ bundle: Bundle) -> Bool {
        #if STORAGEBAR_ENGINE_TEST
            isFixture(bundle.bundleIdentifier ?? "") && batches(bundle) && !worktreeTest(bundle)
                && bundle.object(forInfoDictionaryKey: "StorageBarPolicyTest") as? Bool != true
                && bundle.object(forInfoDictionaryKey: "StorageBarContainerTest") as? Bool == true
        #else
            false
        #endif
    }

    private static func worktreeTest(_ bundle: Bundle) -> Bool {
        isFixture(bundle.bundleIdentifier ?? "") && batches(bundle)
            && bundle.object(forInfoDictionaryKey: "StorageBarWorktreeTest") as? Bool == true
    }

    private static func batches(_ bundle: Bundle) -> Bool {
        bundle.object(forInfoDictionaryKey: "StorageBarCacheBatches") as? Bool == true
    }

    private static func isFixture(_ name: String) -> Bool {
        name.wholeMatch(of: /me\.neonwatty\.storagebar\.fixturepilot[a-f0-9]{32}/) != nil
    }

    private static func pilotDirectory(for bundle: Bundle) -> URL? {
        let pilot = bundle.object(forInfoDictionaryKey: "StorageBarCachePilot") as? Bool == true
        guard pilot != batches(bundle),
            let id = bundle.bundleIdentifier
        else { return nil }
        let app = bundle.bundleURL.standardizedFileURL
        if isFixture(id) {
            return app.deletingLastPathComponent().appending(path: "PilotState", directoryHint: .isDirectory)
        }
        guard id == "me.neonwatty.storagebar", let home = AccountHome.directory,
            app.path == home.appending(path: "Applications/StorageBar.app", directoryHint: .isDirectory).path
        else { return nil }
        return home.appending(path: ".local/state/storagebar", directoryHint: .isDirectory)
    }

    static func resolve(host: URL) throws -> Self {
        let app = host.standardizedFileURL
        guard let bundle = Bundle(url: app), let name = bundle.bundleIdentifier else {
            throw WorkerWire.Failure.unavailable
        }
        let directory = pilotDirectory(for: bundle)
        let worker = app.appending(path: "Contents/XPCServices/StorageBarCacheWorker.xpc")
        let executable = worker.appending(path: "Contents/Helpers/node")
        let module = directory == nil ? "test/rehearsal-scanner.mjs" : "dist/maintenance/pilot-bridge.js"
        let script = worker.appending(path: "Contents/Resources/Scanner/" + module)
        guard directory != nil || isRehearsal(name),
            FileManager.default.isExecutableFile(atPath: executable.path),
            FileManager.default.isReadableFile(atPath: script.path),
            [app, worker, executable, script].allSatisfy({ $0.resolvingSymlinksInPath().path == $0.path })
        else { throw WorkerWire.Failure.unavailable }
        let service = name + ".cacheworker"
        let hostHash = try WorkerSignature.digest(at: app, identifier: name)
        let workerHash = try WorkerSignature.digest(at: worker, identifier: service)
        let binding = try sealedBinding(bundle, script: script)
        let permit = try directory.map { directory in
            let nodeHash = try WorkerSignature.digest(at: executable, identifier: "node")
            let hashes = [hostHash, workerHash, nodeHash].map(WorkerSignature.hex).joined(separator: " ")
            let mode = batches(bundle) ? "batches" : "pilot"
            return PilotPermit(
                directory: directory, registration: "storagebar-cache-\(mode)-v1 \(hashes)\n",
                worktrees: worktreeTest(bundle), containers: containerTest(bundle),
                binding: binding, policy: policyTest(bundle))
        }
        return try Self(
            service: service, hostRequirement: WorkerSignature.requirement(digest: hostHash),
            workerRequirement: WorkerSignature.requirement(digest: workerHash),
            executable: executable, script: script, permit: permit, fixture: isFixture(name))
    }

    static func isRehearsal(_ name: String) -> Bool {
        name.wholeMatch(of: /me\.neonwatty\.storagebar\.fixtureworker[a-f0-9]{32}/) != nil
    }
}
