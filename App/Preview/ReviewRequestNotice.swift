import SwiftUI

struct ReviewRequestNotice: View {
    let preview: CleanupPreview

    var body: some View {
        if let request = preview.pendingRequest {
            Section("Requested cleanup") {
                if preview.review?.requestID == request.id {
                    Text("The request matches your selection. Check the items below before choosing Clean.")
                } else {
                    Text("This request differs from your selection. Use Edit Selection to change what you clean.")
                    ForEach(request.targets, id: \.item.id) { target in
                        Text(verbatim: target.target)
                            .font(.caption.monospaced())
                            .fixedSize(horizontal: false, vertical: true)
                            .textSelection(.enabled)
                    }
                }
            }
        }
    }
}
