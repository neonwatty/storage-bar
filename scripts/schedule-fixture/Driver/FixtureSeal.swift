import CryptoKit
import Foundation

/// The staging command seals the exact Node and scanner files into the signed test bundle.
struct FixtureSeal: Encodable {
    let id: UUID
    let owner: uid_t
    let files: [String: Data]

    init(job: FixtureJob) throws {
        id = job.id
        owner = getuid()
        var files: [String: Data] = [:]
        try Self.collect(job.root, "Scanner", into: &files)
        try Self.collect(job.root, "node", into: &files)
        self.files = files
    }

    func encoded() throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        return try encoder.encode(self)
    }

    private static func collect(_ root: String, _ name: String, into files: inout [String: Data]) throws {
        let path = root + "/" + name
        var info = stat()
        guard lstat(path, &info) == 0, info.st_uid == getuid(), info.st_mode & 0o022 == 0
        else { throw ScheduleError.unverifiedJob }
        if info.st_mode & S_IFMT == S_IFDIR {
            for child in try FileManager.default.contentsOfDirectory(atPath: path) {
                try collect(root, name + "/" + child, into: &files)
            }
        } else {
            guard info.st_mode & S_IFMT == S_IFREG, info.st_nlink == 1 else { throw ScheduleError.unverifiedJob }
            let bytes = try Data(contentsOf: URL(filePath: path), options: .mappedIfSafe)
            files[name] = Data(SHA256.hash(data: bytes))
        }
    }
}
