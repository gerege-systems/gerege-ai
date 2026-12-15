import Foundation

/// One line per native action the agent asked for: what, how it was approved, and the result.
struct AuditEntry: Codable, Identifiable {
    var id = UUID()
    var time = Date()
    var action: String
    var approval: String   // "user", "auto", "policy"
    var result: String     // "allowed", "denied", "failed"
    var risk: String       // "low", "medium", "high"
}

final class AuditLog: ObservableObject {
    static let shared = AuditLog()
    @Published private(set) var recent: [AuditEntry] = []

    private let fileURL = AppConfig.supportDirectory.appendingPathComponent("audit.jsonl")
    private let encoder: JSONEncoder = {
        let e = JSONEncoder()
        e.dateEncodingStrategy = .iso8601
        return e
    }()

    private init() { recent = load(limit: 200) }

    func record(action: String, approval: String, result: String, risk: String) {
        let entry = AuditEntry(action: action, approval: approval, result: result, risk: risk)
        if let data = try? encoder.encode(entry), var line = String(data: data, encoding: .utf8) {
            line += "\n"
            if let handle = try? FileHandle(forWritingTo: fileURL) {
                defer { try? handle.close() }
                _ = try? handle.seekToEnd()
                try? handle.write(contentsOf: Data(line.utf8))
            } else {
                try? Data(line.utf8).write(to: fileURL)
            }
        }
        DispatchQueue.main.async {
            self.recent.insert(entry, at: 0)
            if self.recent.count > 200 { self.recent.removeLast(self.recent.count - 200) }
        }
    }

    private func load(limit: Int) -> [AuditEntry] {
        guard let text = try? String(contentsOf: fileURL, encoding: .utf8) else { return [] }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let entries = text.split(separator: "\n").suffix(limit).compactMap {
            try? decoder.decode(AuditEntry.self, from: Data($0.utf8))
        }
        return entries.reversed()
    }
}
