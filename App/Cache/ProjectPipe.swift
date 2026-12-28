import Darwin
import Foundation

enum ProjectPipe {
    static func exchange(_ request: ProjectScanner.Request) async throws -> ProjectScanner.Reply {
        try await withCheckedThrowingContinuation { continuation in
            DispatchQueue.global(qos: .utility).async {
                continuation.resume(with: Result { try send(request) })
            }
        }
    }

    private static func send(_ request: ProjectScanner.Request) throws -> ProjectScanner.Reply {
        let input = FileHandle.standardInput
        let output = FileHandle.standardOutput
        for channel in [input, output] {
            var info = stat()
            guard fstat(channel.fileDescriptor, &info) == 0,
                [S_IFSOCK, S_IFIFO].contains(info.st_mode & S_IFMT)
            else { throw ReportReadError.unsupported }
        }
        var data = try JSONEncoder().encode(request)
        data.append(10)
        try output.write(contentsOf: data)
        let deadline = ContinuousClock.now.advanced(by: .seconds(90))
        var response = Data()
        while response.count < 4_194_304 {
            var channel = pollfd(fd: input.fileDescriptor, events: Int16(POLLIN), revents: 0)
            let remaining = ContinuousClock.now.duration(to: deadline).components.seconds
            guard remaining > 0, poll(&channel, 1, Int32(remaining * 1_000)) == 1 else {
                throw ReportReadError.unsupported
            }
            let chunk = input.availableData
            guard !chunk.isEmpty else { throw ReportReadError.unsupported }
            response.append(chunk)
            if response.last == 10 {
                return try JSONDecoder().decode(ProjectScanner.Reply.self, from: response)
            }
        }
        throw ReportReadError.unsupported
    }
}
