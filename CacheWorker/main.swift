import Foundation

let bundle = Bundle.main.bundleURL
let host = bundle.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
guard let pair = try? WorkerPair.resolve(host: host), Bundle.main.bundleIdentifier == pair.service,
    bundle.path == host.appending(path: "Contents/XPCServices/StorageBarCacheWorker.xpc").path
else { exit(EXIT_FAILURE) }

let delegate = WorkerListener(requirement: pair.hostRequirement) {
    try WorkerProcess(executable: pair.executable, script: pair.script)
}
let listener = NSXPCListener.service()
listener.delegate = delegate
withExtendedLifetime(delegate) { listener.resume() }
