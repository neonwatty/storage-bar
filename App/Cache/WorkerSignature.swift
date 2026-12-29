import Foundation
import Security

enum WorkerSignature {
    static func digest(at bundle: URL, identifier: String) throws -> Data {
        var code: SecStaticCode?
        var information: CFDictionary?
        let flags = SecCSFlags(rawValue: kSecCSStrictValidate | kSecCSCheckNestedCode)
        guard SecStaticCodeCreateWithPath(bundle as CFURL, [], &code) == errSecSuccess, let code,
            SecStaticCodeCheckValidity(code, flags, nil) == errSecSuccess,
            SecCodeCopySigningInformation(
                code, SecCSFlags(rawValue: kSecCSSigningInformation), &information) == errSecSuccess,
            let values = information as? [String: Any],
            values[kSecCodeInfoIdentifier as String] as? String == identifier,
            let digest = values[kSecCodeInfoUnique as String] as? Data, digest.count == 20
        else { throw WorkerWire.Failure.unavailable }
        return digest
    }

    static func hex(_ digest: Data) -> String {
        digest.map { String(format: "%02x", $0) }.joined()
    }

    static func requirement(digest: Data) throws -> String {
        guard digest.count == 20 else { throw WorkerWire.Failure.unavailable }
        let expression = "cdhash H\"\(hex(digest))\""
        var requirement: SecRequirement?
        guard SecRequirementCreateWithString(expression as CFString, [], &requirement) == errSecSuccess
        else { throw WorkerWire.Failure.unavailable }
        return expression
    }
}
