import SwiftUI

struct CleanupOutcomeRow: View {
    let result: CleanupOutcome

    var body: some View {
        LabeledContent {
            Text(detail)
                .foregroundStyle(.secondary)
        } label: {
            Text(result.item.name)
            Text(result.item.location)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(result.item.name), \(result.item.location), \(detail)")
    }

    private var detail: String {
        if case .held(let reason) = result.status { return reason }
        return result.status.title
    }
}
