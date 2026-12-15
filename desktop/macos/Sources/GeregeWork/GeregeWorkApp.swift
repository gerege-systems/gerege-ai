import AppKit
import SwiftUI

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        // Lets a bare `swift run` build show a Dock icon and take focus like the bundled app.
        NSApp.setActivationPolicy(.regular)
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func applicationWillTerminate(_ notification: Notification) {
        PowerManager.shared.setKeepAwake(false)
    }
}

@main
struct GeregeWorkApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var store = WebStore()

    var body: some Scene {
        // One window: the app has a single web view, which cannot be shown in two windows at once.
        Window("Gerege Work", id: "main") {
            WebContainer(store: store)
                .frame(minWidth: 960, minHeight: 640)
        }
        .defaultSize(width: 1440, height: 900)
        .commands {
            CommandGroup(replacing: .newItem) {
                Button("Шинэ даалгавар") { store.open(path: "/c/new") }
                    .keyboardShortcut("n", modifiers: .command)
            }
            CommandGroup(after: .toolbar) {
                Button("Нүүр хуудас") { store.loadHome() }
                    .keyboardShortcut("h", modifiers: [.command, .shift])
                Button("Дахин ачаалах") { store.webView.reload() }
                    .keyboardShortcut("r", modifiers: .command)
            }
        }

        Settings {
            SettingsView(store: store)
        }
    }
}
