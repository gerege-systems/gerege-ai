import SwiftUI

struct SettingsView: View {
    let store: WebStore

    var body: some View {
        TabView {
            GeneralSettings(store: store)
                .tabItem { Label("Ерөнхий", systemImage: "gearshape") }
            SecurityCenter()
                .tabItem { Label("Аюулгүй байдлын төв", systemImage: "lock.shield") }
        }
        .frame(width: 620, height: 480)
    }
}

private struct GeneralSettings: View {
    let store: WebStore
    @ObservedObject private var folders = FolderAccess.shared
    @State private var server = AppConfig.serverURL.absoluteString
    @State private var keepAwake = PowerManager.shared.isKeepingAwake

    var body: some View {
        Form {
            Section("Сервер") {
                TextField("Хаяг", text: $server)
                    .onSubmit {
                        if let url = URL(string: server), url.host != nil {
                            AppConfig.serverURL = url
                            server = AppConfig.serverURL.absoluteString
                            store.loadHome()
                        }
                    }
                Text("https хаяг оруулаад Enter дарна. Уугуул холбоос зөвхөн энэ серверт хариулна.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            Section("Товлосон даалгавар") {
                Toggle("Системийг сэрүүн байлгах", isOn: $keepAwake)
                    .onChange(of: keepAwake) { _, on in
                        PowerManager.shared.setKeepAwake(on)
                        keepAwake = PowerManager.shared.isKeepingAwake
                    }
            }
            Section("Ажлын хавтас") {
                if folders.folders.isEmpty {
                    Text("Хавтас сонгоогүй байна.").foregroundStyle(.secondary)
                }
                ForEach(folders.folders, id: \.self) { path in
                    HStack {
                        Text(path).lineLimit(1).truncationMode(.middle)
                        Spacer()
                        Button("Хасах") { folders.remove(path) }
                    }
                }
                Button("Хавтас нэмэх…") { _ = folders.pick() }
            }
        }
        .formStyle(.grouped)
    }
}

private struct SecurityCenter: View {
    @ObservedObject private var computer = ComputerControl.shared
    @ObservedObject private var audit = AuditLog.shared
    @State private var refresh = 0

    var body: some View {
        Form {
            Section("Компьютер удирдлага") {
                Picker("Бодлого", selection: $computer.policy) {
                    ForEach(ComputerPolicy.allCases) { policy in
                        Text(policy.label).tag(policy)
                    }
                }
                Text("Дэлгэц дээрх бүх зүйл агшинд орж болно. Эмзэг цонхоо хаагаарай.")
                    .font(.footnote).foregroundStyle(.secondary)
                permissionRow("Accessibility", granted: computer.hasAccessibility) {
                    computer.requestAccessibility()
                }
                permissionRow("Дэлгэцийн бичлэг", granted: computer.hasScreenRecording) {
                    computer.requestScreenRecording()
                }
            }
            .id(refresh)

            Section("Зөвшөөрөл, хамгаалалтын бүртгэл") {
                if audit.recent.isEmpty {
                    Text("Бүртгэл алга.").foregroundStyle(.secondary)
                }
                ForEach(audit.recent.prefix(50)) { entry in
                    HStack(alignment: .firstTextBaseline) {
                        Text(entry.action).lineLimit(1)
                        Spacer()
                        Text(label(for: entry))
                            .foregroundStyle(entry.result == "allowed" ? Color.secondary : Color.red)
                        Text(entry.time, style: .time).foregroundStyle(.secondary)
                    }
                    .font(.callout)
                }
            }
        }
        .formStyle(.grouped)
    }

    private func label(for entry: AuditEntry) -> String {
        let result: String
        switch entry.result {
        case "allowed": result = "Зөвшөөрсөн"
        case "denied": result = "Татгалзсан"
        default: result = "Алдаа"
        }
        let approval: String
        switch entry.approval {
        case "user": approval = "гараар"
        case "auto": approval = "автоматаар"
        default: approval = "бодлогоор"
        }
        return "\(result) · \(approval)"
    }

    private func permissionRow(_ title: String, granted: Bool, request: @escaping () -> Void) -> some View {
        HStack {
            Text(title)
            Spacer()
            if granted {
                Text("Олгосон").foregroundStyle(.secondary)
            } else {
                Button("Эрх хүсэх") {
                    request()
                    refresh += 1
                }
            }
        }
    }
}
