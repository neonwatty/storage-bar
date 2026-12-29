import Foundation

let bundle = Bundle.main.bundleURL
let host = bundle.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
guard let pair = try? RoutinePair.resolve(host: host), Bundle.main.bundleIdentifier == pair.service,
    bundle.path == host.appending(path: "Contents/XPCServices/StorageBarRoutineWorker.xpc").path
else { exit(EXIT_FAILURE) }

let delegate = WorkerListener(requirement: pair.hostRequirement) {
    let permit = RoutinePermit(host: host, registration: pair.registration)
    try permit.verify()
    let inventory = permit.inventory.path
    let scanner = pair.script.deletingLastPathComponent().path
    let arguments = [
        "--permission", "--allow-fs-read=" + scanner, "--allow-fs-read=" + inventory,
        pair.script.path, String(ProcessInfo.processInfo.processIdentifier)
    ]
    return try WorkerProcess(
        executable: pair.executable, script: pair.script, timeout: .seconds(15),
        arguments: arguments, environment: ["HOME": inventory]
    ) { message in
        try RoutineRequest.validate(message)
        guard try RoutinePair.resolve(host: host) == pair else { throw WorkerWire.Failure.unavailable }
        try permit.verify()
        return message
    }
}
let listener = NSXPCListener.service()
listener.delegate = delegate
withExtendedLifetime(delegate) { listener.resume() }
