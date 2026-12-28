import Foundation

@objc(StorageBarCacheExchange)
protocol WorkerContract {
    func exchange(_ message: Data, version: Int, reply: @escaping @Sendable (Data?, Int) -> Void)
}

enum WorkerWire {
    static let version = 1
    static let requestLimit = 512 * 1024
    static let responseLimit = 16 * 1024 * 1024

    enum Failure: Error {
        case unavailable
        case incompatible
        case disconnected
    }

    static func accepts(_ message: Data, version: Int) -> Bool {
        version == Self.version && !message.isEmpty && message.count <= requestLimit
            && !message.contains(10) && !message.contains(13)
    }
}
