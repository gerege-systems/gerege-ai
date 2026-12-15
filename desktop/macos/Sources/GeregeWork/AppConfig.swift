import Foundation

/// Where the app points and which hosts it trusts.
enum AppConfig {
    static let defaultServer = "https://gerege.ai"
    private static let serverKey = "serverURL"

    /// The Gerege AI server this app shows. Change it in Settings for a self-hosted or staging server.
    static var serverURL: URL {
        get {
            if let raw = UserDefaults.standard.string(forKey: serverKey),
               let url = URL(string: raw), url.scheme == "https" || url.host == "localhost" {
                return url
            }
            return URL(string: defaultServer)!
        }
        set { UserDefaults.standard.set(newValue.absoluteString, forKey: serverKey) }
    }

    /// Hosts that stay inside the app window: the server and the TokenHub sign-in.
    static var inAppHosts: Set<String> {
        var hosts: Set<String> = ["sso.tokenhub.mn"]
        if let host = serverURL.host { hosts.insert(host) }
        return hosts
    }

    /// The native bridge answers pages from this host only.
    static var bridgeHost: String? { serverURL.host }

    static var supportDirectory: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let dir = base.appendingPathComponent("GeregeWork", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }
}
