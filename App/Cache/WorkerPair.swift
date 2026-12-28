import Foundation
import Security

/// An ad hoc pair only identifies the two binaries in one disposable build.
/// A live installation needs an independently approved signing identity.
struct WorkerPair: Sendable {
    let service: String
    let hostRequirement: String
    let workerRequirement: String
    let executable: URL
    let script: URL

    static func resolve(host: URL) throws -> Self {
        let app = host.standardizedFileURL
        let worker = app.appending(path: "Contents/XPCServices/StorageBarCacheWorker.xpc")
        let executable = worker.appending(path: "Contents/Helpers/node")
        let script = worker.appending(path: "Contents/Resources/Scanner/test/rehearsal-scanner.mjs")
        guard let name = Bundle(url: app)?.bundleIdentifier, isRehearsal(name),
            FileManager.default.isExecutableFile(atPath: executable.path),
            FileManager.default.isReadableFile(atPath: script.path),
            [app, worker, executable, script].allSatisfy({ $0.resolvingSymlinksInPath().path == $0.path })
        else { throw WorkerWire.Failure.unavailable }
        let service = name + ".cacheworker"
        return try Self(
            service: service, hostRequirement: requirement(at: app, identifier: name),
            workerRequirement: requirement(at: worker, identifier: service),
            executable: executable, script: script)
    }

    static func isRehearsal(_ name: String) -> Bool {
        name.wholeMatch(of: /me\.neonwatty\.storagebar\.fixtureworker[a-f0-9]{32}/) != nil
    }

    private static func requirement(at bundle: URL, identifier: String) throws -> String {
        var code: SecStaticCode?
        var information: CFDictionary?
        let flags = SecCSFlags(rawValue: 0)
        guard SecStaticCodeCreateWithPath(bundle as CFURL, flags, &code) == errSecSuccess, let code,
            SecStaticCodeCheckValidity(code, flags, nil) == errSecSuccess,
            SecCodeCopySigningInformation(
                code, SecCSFlags(rawValue: kSecCSSigningInformation), &information) == errSecSuccess,
            let values = information as? [String: Any],
            values[kSecCodeInfoIdentifier as String] as? String == identifier,
            let digest = values[kSecCodeInfoUnique as String] as? Data
        else { throw WorkerWire.Failure.unavailable }
        return try requirement(digest: digest)
    }

    static func requirement(digest: Data) throws -> String {
        guard digest.count == 20 else { throw WorkerWire.Failure.unavailable }
        let hex = digest.map { String(format: "%02x", $0) }.joined()
        let expression = "cdhash H\"\(hex)\""
        var requirement: SecRequirement?
        guard SecRequirementCreateWithString(expression as CFString, [], &requirement) == errSecSuccess
        else { throw WorkerWire.Failure.unavailable }
        return expression
    }
}
