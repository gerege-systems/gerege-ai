import AppKit
import SwiftUI
import WebKit

/// Owns the one web view that shows the Gerege AI client, and decides what may load in it.
@MainActor
final class WebStore: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    let webView: WKWebView
    private let bridge: NativeBridge

    /// Runs before any page script. Exposes the bridge as `window.geregeNative`.
    private static let bootstrap = """
    (function () {
      if (window.geregeNative) { return; }
      var handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.geregeNative;
      if (!handler) { return; }
      window.geregeNative = {
        platform: 'macos',
        call: function (method, params) { return handler.postMessage({ method: method, params: params || {} }); }
      };
      if (document.documentElement) { document.documentElement.setAttribute('data-gerege-work', 'macos'); }
    })();
    """

    override init() {
        let bridge = NativeBridge()
        let controller = WKUserContentController()
        controller.addScriptMessageHandler(bridge, contentWorld: .page, name: NativeBridge.name)
        controller.addUserScript(
            WKUserScript(source: WebStore.bootstrap, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        )
        let configuration = WKWebViewConfiguration()
        configuration.userContentController = controller
        configuration.websiteDataStore = .default()
        self.bridge = bridge
        self.webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        loadHome()
    }

    func loadHome() {
        webView.load(URLRequest(url: AppConfig.serverURL))
    }

    func open(path: String) {
        guard let url = URL(string: path, relativeTo: AppConfig.serverURL) else { return }
        webView.load(URLRequest(url: url))
    }

    private func staysInApp(_ url: URL) -> Bool {
        guard let scheme = url.scheme, scheme == "http" || scheme == "https" else { return true }
        guard let host = url.host else { return true }
        return AppConfig.inAppHosts.contains(host)
    }

    // MARK: WKNavigationDelegate

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        let isMainFrame = navigationAction.targetFrame?.isMainFrame ?? true
        if isMainFrame,
           navigationAction.navigationType == .linkActivated,
           let url = navigationAction.request.url,
           !staysInApp(url) {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    // MARK: WKUIDelegate

    /// `target="_blank"` and `window.open`: keep trusted hosts in this window, send the rest to the default browser.
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url {
            if staysInApp(url) {
                webView.load(navigationAction.request)
            } else {
                NSWorkspace.shared.open(url)
            }
        }
        return nil
    }

    /// `<input type="file">` needs a native panel on macOS.
    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.begin { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    /// Microphone for voice input: the server may ask (macOS still shows its own prompt); other origins are refused.
    func webView(
        _ webView: WKWebView,
        requestMediaCapturePermissionFor origin: WKSecurityOrigin,
        initiatedByFrame frame: WKFrameInfo,
        type: WKMediaCaptureType,
        decisionHandler: @escaping (WKPermissionDecision) -> Void
    ) {
        let trusted = origin.host == AppConfig.bridgeHost && type == .microphone
        decisionHandler(trusted ? .prompt : .deny)
    }
}

struct WebContainer: NSViewRepresentable {
    let store: WebStore

    func makeNSView(context: Context) -> WKWebView { store.webView }
    func updateNSView(_ nsView: WKWebView, context: Context) {}
}
