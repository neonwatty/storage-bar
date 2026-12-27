enum ReportReadError: Error {
    case notFound
    case accessLost
    case unsupported

    var message: String {
        switch self {
        case .notFound: "No daily reports in this folder."
        case .accessLost: "Report folder access was lost. Choose the folder again."
        case .unsupported: "This report format is unsupported."
        }
    }
}
