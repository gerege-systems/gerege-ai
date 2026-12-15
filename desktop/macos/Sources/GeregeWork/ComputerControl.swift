import AppKit
import ApplicationServices
import ScreenCaptureKit

/// How screen, mouse, and keyboard actions are approved.
enum ComputerPolicy: String, CaseIterable, Identifiable {
    case ask        // confirm every action (default)
    case auto       // act without asking
    case disabled   // refuse everything

    var id: String { rawValue }
    var label: String {
        switch self {
        case .ask: return "Тухай бүр асуух"
        case .auto: return "Автоматаар гүйцэтгэх"
        case .disabled: return "Идэвхгүй"
        }
    }
}

enum ComputerError: LocalizedError {
    case disabled
    case denied
    case missingPermission(String)
    case failed(String)

    var errorDescription: String? {
        switch self {
        case .disabled: return "computer_control_disabled"
        case .denied: return "denied_by_user"
        case .missingPermission(let name): return "missing_permission:\(name)"
        case .failed(let why): return "failed:\(why)"
        }
    }
}

/// Screen capture and input events on this Mac. Every action passes `authorize` first and is written to the audit log.
@MainActor
final class ComputerControl: ObservableObject {
    static let shared = ComputerControl()
    private let policyKey = "computerPolicy"

    @Published var policy: ComputerPolicy {
        didSet { UserDefaults.standard.set(policy.rawValue, forKey: policyKey) }
    }

    private init() {
        let raw = UserDefaults.standard.string(forKey: policyKey) ?? ComputerPolicy.ask.rawValue
        policy = ComputerPolicy(rawValue: raw) ?? .ask
    }

    var hasAccessibility: Bool { AXIsProcessTrusted() }
    var hasScreenRecording: Bool { CGPreflightScreenCaptureAccess() }

    func requestAccessibility() {
        let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        _ = AXIsProcessTrustedWithOptions(options)
    }

    func requestScreenRecording() {
        _ = CGRequestScreenCaptureAccess()
    }

    /// Applies the policy. Returns how the action was approved, or throws and logs the refusal.
    private func authorize(_ description: String, risk: String) throws -> String {
        switch policy {
        case .disabled:
            AuditLog.shared.record(action: description, approval: "policy", result: "denied", risk: risk)
            throw ComputerError.disabled
        case .auto:
            return "auto"
        case .ask:
            let alert = NSAlert()
            alert.alertStyle = risk == "low" ? .informational : .warning
            alert.messageText = "Gerege Work таны компьютер дээр үйлдэл хийх гэж байна"
            alert.informativeText = description
            alert.addButton(withTitle: "Зөвшөөрөх")
            alert.addButton(withTitle: "Татгалзах")
            if alert.runModal() == .alertFirstButtonReturn {
                return "user"
            }
            AuditLog.shared.record(action: description, approval: "user", result: "denied", risk: risk)
            throw ComputerError.denied
        }
    }

    private func finish(_ description: String, approval: String, risk: String, error: Error?) {
        AuditLog.shared.record(
            action: description,
            approval: approval,
            result: error == nil ? "allowed" : "failed",
            risk: risk
        )
    }

    /// JPEG of the main display at point resolution, so image coordinates equal click coordinates.
    func screenshot() async throws -> [String: Any] {
        let description = "Дэлгэцийн агшин авах"
        let approval = try authorize(description, risk: "medium")
        guard hasScreenRecording else {
            finish(description, approval: approval, risk: "medium", error: ComputerError.denied)
            throw ComputerError.missingPermission("screen_recording")
        }
        do {
            let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
            let mainID = CGMainDisplayID()
            guard let display = content.displays.first(where: { $0.displayID == mainID }) ?? content.displays.first else {
                throw ComputerError.failed("no_display")
            }
            let filter = SCContentFilter(display: display, excludingWindows: [])
            let configuration = SCStreamConfiguration()
            configuration.width = display.width
            configuration.height = display.height
            let image = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: configuration)
            let bitmap = NSBitmapImageRep(cgImage: image)
            guard let data = bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.7]) else {
                throw ComputerError.failed("encode")
            }
            finish(description, approval: approval, risk: "medium", error: nil)
            return [
                "mimeType": "image/jpeg",
                "base64": data.base64EncodedString(),
                "width": display.width,
                "height": display.height,
            ]
        } catch {
            finish(description, approval: approval, risk: "medium", error: error)
            throw error
        }
    }

    func click(x: Double, y: Double, double: Bool) throws {
        let description = "Хулганаар дарах: (\(Int(x)), \(Int(y)))" + (double ? " ×2" : "")
        let approval = try authorize(description, risk: "medium")
        guard hasAccessibility else {
            finish(description, approval: approval, risk: "medium", error: ComputerError.denied)
            throw ComputerError.missingPermission("accessibility")
        }
        let source = CGEventSource(stateID: .hidSystemState)
        let point = CGPoint(x: x, y: y)
        let clicks = double ? 2 : 1
        for index in 1...clicks {
            for type in [CGEventType.leftMouseDown, CGEventType.leftMouseUp] {
                let event = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: point, mouseButton: .left)
                event?.setIntegerValueField(.mouseEventClickState, value: Int64(index))
                event?.post(tap: .cghidEventTap)
            }
        }
        finish(description, approval: approval, risk: "medium", error: nil)
    }

    func type(text: String) throws {
        // The audit line records the length only: typed text may be private.
        let description = "Гараас бичих: \(text.count) тэмдэгт"
        let approval = try authorize(description + "\n\n«\(String(text.prefix(200)))»", risk: "medium")
        guard hasAccessibility else {
            finish(description, approval: approval, risk: "medium", error: ComputerError.denied)
            throw ComputerError.missingPermission("accessibility")
        }
        let source = CGEventSource(stateID: .hidSystemState)
        let units = Array(text.utf16)
        var offset = 0
        while offset < units.count {
            let chunk = Array(units[offset..<min(offset + 20, units.count)])
            for keyDown in [true, false] {
                let event = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: keyDown)
                event?.keyboardSetUnicodeString(stringLength: chunk.count, unicodeString: chunk)
                event?.post(tap: .cghidEventTap)
            }
            offset += chunk.count
        }
        finish(description, approval: approval, risk: "medium", error: nil)
    }

    func key(code: Int, modifiers: [String]) throws {
        let description = "Товч дарах: код \(code)" + (modifiers.isEmpty ? "" : " + " + modifiers.joined(separator: "+"))
        let approval = try authorize(description, risk: "medium")
        guard hasAccessibility else {
            finish(description, approval: approval, risk: "medium", error: ComputerError.denied)
            throw ComputerError.missingPermission("accessibility")
        }
        var flags: CGEventFlags = []
        for modifier in modifiers {
            switch modifier {
            case "cmd": flags.insert(.maskCommand)
            case "shift": flags.insert(.maskShift)
            case "alt": flags.insert(.maskAlternate)
            case "ctrl": flags.insert(.maskControl)
            default: break
            }
        }
        let source = CGEventSource(stateID: .hidSystemState)
        for keyDown in [true, false] {
            let event = CGEvent(keyboardEventSource: source, virtualKey: CGKeyCode(code), keyDown: keyDown)
            event?.flags = flags
            event?.post(tap: .cghidEventTap)
        }
        finish(description, approval: approval, risk: "medium", error: nil)
    }
}
