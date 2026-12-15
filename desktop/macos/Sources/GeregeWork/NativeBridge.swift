import AppKit
import UserNotifications
import WebKit

/// `window.geregeNative.call(method, params)` in the web client lands here.
/// Only the main frame of the configured server may call it.
final class NativeBridge: NSObject, WKScriptMessageHandlerWithReply {
    static let name = "geregeNative"

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame,
              let allowed = AppConfig.bridgeHost,
              origin.host == allowed,
              origin.port == (AppConfig.serverURL.port ?? 0),
              origin.protocol == "https" || origin.host == "localhost" else {
            replyHandler(nil, "origin_not_allowed")
            return
        }
        guard let body = message.body as? [String: Any], let method = body["method"] as? String else {
            replyHandler(nil, "bad_request")
            return
        }
        let params = body["params"] as? [String: Any] ?? [:]
        Task { @MainActor in
            do {
                let result = try await self.handle(method: method, params: params)
                replyHandler(result, nil)
            } catch {
                replyHandler(nil, error.localizedDescription)
            }
        }
    }

    @MainActor
    private func handle(method: String, params: [String: Any]) async throws -> Any {
        let computer = ComputerControl.shared
        switch method {
        case "app.info":
            let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "dev"
            return ["platform": "macos", "version": version, "computerName": Host.current().localizedName ?? "Mac"]

        case "notify":
            let title = params["title"] as? String ?? "Gerege Work"
            let body = params["body"] as? String ?? ""
            try await notify(title: title, body: body)
            // Title and body may be private: the audit line names the action only.
            AuditLog.shared.record(action: "notify", approval: "auto", result: "allowed", risk: "low")
            return ["ok": true]

        case "power.keepAwake":
            let on = params["on"] as? Bool ?? false
            PowerManager.shared.setKeepAwake(on)
            AuditLog.shared.record(
                action: "power.keepAwake: \(on)", approval: "auto",
                result: PowerManager.shared.isKeepingAwake == on ? "allowed" : "failed", risk: "low"
            )
            return ["on": PowerManager.shared.isKeepingAwake]

        case "folders.list":
            return ["folders": FolderAccess.shared.folders]

        case "folders.pick":
            let picked = FolderAccess.shared.pick()
            AuditLog.shared.record(
                action: "folders.pick: \(picked.count)", approval: "user",
                result: picked.isEmpty ? "denied" : "allowed", risk: "low"
            )
            return ["folders": picked]

        case "computer.status":
            return [
                "policy": computer.policy.rawValue,
                "accessibility": computer.hasAccessibility,
                "screenRecording": computer.hasScreenRecording,
            ]

        case "computer.screenshot":
            return try await computer.screenshot()

        case "computer.click":
            guard let x = params["x"] as? Double, let y = params["y"] as? Double else {
                throw ComputerError.failed("x_and_y_required")
            }
            try computer.click(x: x, y: y, double: params["double"] as? Bool ?? false)
            return ["ok": true]

        case "computer.type":
            guard let text = params["text"] as? String, !text.isEmpty else {
                throw ComputerError.failed("text_required")
            }
            try computer.type(text: text)
            return ["ok": true]

        case "computer.key":
            guard let code = params["code"] as? Int else {
                throw ComputerError.failed("code_required")
            }
            try computer.key(code: code, modifiers: params["modifiers"] as? [String] ?? [])
            return ["ok": true]

        default:
            throw ComputerError.failed("unknown_method")
        }
    }

    private func notify(title: String, body: String) async throws {
        // Without a bundle identifier (a bare `swift run`) the notification center is unavailable.
        guard Bundle.main.bundleIdentifier != nil else { return }
        let center = UNUserNotificationCenter.current()
        let granted = try await center.requestAuthorization(options: [.alert, .sound, .badge])
        guard granted else { return }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        try await center.add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
    }
}
