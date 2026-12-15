import AppKit

/// Working folders the user picked. The agent may only be told about folders listed here.
final class FolderAccess: ObservableObject {
    static let shared = FolderAccess()
    private let key = "workingFolders"
    @Published private(set) var folders: [String]

    private init() {
        folders = UserDefaults.standard.stringArray(forKey: key) ?? []
    }

    /// Opens the system folder picker. Returns the chosen paths (empty if cancelled).
    @MainActor
    func pick() -> [String] {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.allowsMultipleSelection = true
        panel.prompt = "Сонгох"
        panel.message = "Gerege Work-ийн уншиж, бичиж болох хавтсыг сонгоно уу."
        guard panel.runModal() == .OK else { return [] }
        let picked = panel.urls.map { $0.path }
        for path in picked where !folders.contains(path) { folders.append(path) }
        UserDefaults.standard.set(folders, forKey: key)
        return picked
    }

    func remove(_ path: String) {
        folders.removeAll { $0 == path }
        UserDefaults.standard.set(folders, forKey: key)
    }
}
