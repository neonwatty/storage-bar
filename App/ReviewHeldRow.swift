import SwiftUI

struct ReviewHeldRow: View {
    let count: Int
    let showItems: () -> Void

    var body: some View {
        LabeledContent {
            Button("View Held Items…", action: showItems)
        } label: {
            Text("Held")
            Text(count == 1 ? "1 item" : "\(count) items")
        }
    }
}
