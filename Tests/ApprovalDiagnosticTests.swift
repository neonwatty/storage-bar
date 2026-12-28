import Foundation
import Testing

@testable import StorageBar

struct ApprovalDiagnosticTests {
    @Test func logsOnlyApprovalIdentityEventAndReason() throws {
        let identifier = "b5f8d9b5-b106-45c2-a7fa-7da29e4e05a1"
        let id = try #require(UUID(uuidString: identifier))
        let events = [
            ApprovalDiagnostic(id: id, event: .created, reason: nil),
            ApprovalDiagnostic(id: id, event: .consumed, reason: nil),
            ApprovalDiagnostic(id: id, event: .rejected, reason: .duplicate),
            ApprovalDiagnostic(id: id, event: .rejected, reason: .invalidTarget)
        ]
        #expect(
            events.map(\.message) == [
                "approval=\(identifier) event=created reason=-",
                "approval=\(identifier) event=consumed reason=-",
                "approval=\(identifier) event=rejected reason=duplicate",
                "approval=\(identifier) event=rejected reason=invalid-target"
            ])
    }
}
