import Darwin
import Foundation

enum RegisteredDirectory {
    static func verified(_ directory: URL, pin: String, registration: String) throws -> Int32 {
        guard let real = realpath(directory.path, nil) else { throw WorkerWire.Failure.unavailable }
        defer { free(real) }
        guard String(cString: real) == directory.path else { throw WorkerWire.Failure.unavailable }
        let flags = O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK
        let folder = open(directory.path, flags | O_DIRECTORY)
        guard folder >= 0 else { throw WorkerWire.Failure.unavailable }
        do {
            var info = stat()
            guard fstat(folder, &info) == 0, info.st_uid == geteuid(), info.st_mode & 0o7777 == 0o700 else {
                throw WorkerWire.Failure.unavailable
            }
            let file = openat(folder, pin, flags)
            guard file >= 0 else { throw WorkerWire.Failure.unavailable }
            defer { close(file) }
            let expected = Data(registration.utf8)
            guard fstat(file, &info) == 0, info.st_mode & S_IFMT == S_IFREG, info.st_nlink == 1,
                info.st_uid == geteuid(), info.st_mode & 0o7777 == 0o600, info.st_size == expected.count,
                try FileHandle(fileDescriptor: file, closeOnDealloc: false).read(upToCount: expected.count + 1)
                    == expected
            else { throw WorkerWire.Failure.unavailable }
            return folder
        } catch {
            close(folder)
            throw error
        }
    }
}
