import Darwin
import Foundation

enum AccountHome {
    static var directory: URL? {
        // FileManager can return the app container as home inside the sandbox.
        var account = passwd()
        var found: UnsafeMutablePointer<passwd>?
        let capacity = max(16_384, sysconf(_SC_GETPW_R_SIZE_MAX))
        var buffer = [CChar](repeating: 0, count: capacity)
        if getpwuid_r(getuid(), &account, &buffer, capacity, &found) == 0, found != nil, let home = account.pw_dir {
            return URL(fileURLWithPath: String(cString: home), isDirectory: true)
        }
        return nil
    }
}
