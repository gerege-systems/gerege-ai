# Gerege Work — macOS апп

Одоо байгаа Gerege AI вэб клиентийг уугуул Swift цонхонд (WKWebView) ачаалж, вэбээс хүрч чадахгүй
чадваруудыг `window.geregeNative` холбоосоор өгдөг нимгэн бүрхүүл.

**Төлөв: эхний хувилбар.** macOS 26, Swift 6.4 дээр алдаа, анхааруулгагүй хөрвүүлэгдэж, цонх
серверийг ачаалж TokenHub нэвтрэх хуудас руу шилждэг нь шалгагдсан.

## Ажиллуулах (macOS 14+, Xcode command line tools)

```sh
cd desktop/macos
swift run                 # хөгжүүлэлтийн горим
sh scripts/bundle.sh      # build/Gerege Work.app (гарын үсэггүй)
```

Мэдэгдэл, эрхийн хүсэлт зөв ажиллахын тулд `.app` багцаар ажиллуулна.

macOS 27-ийн SDK дээр SwiftUI-ийн `@State` macro болсон бөгөөд Command Line Tools-д түүний plugin
байхгүй («SwiftUIMacros.StateMacro could not be found» алдаа). `bundle.sh` Xcode суусан бол түүний plugin-ийг
автоматаар ашиглана. `swift run`-д гараар өгнө:

```sh
swift run -Xswiftc -plugin-path -Xswiftc /Applications/Xcode.app/Contents/Developer/Platforms/MacOSX.platform/Developer/usr/lib/swift/host/plugins
```

## Бүтэц

| Файл | Үүрэг |
|---|---|
| `GeregeWorkApp.swift` | Цонх, цэс, товчлол (⌘N шинэ даалгавар, ⌘R дахин ачаалах), Тохиргоо |
| `WebStore.swift` | WKWebView, аль хост апп дотор үлдэхийг шийднэ, файл сонгох, микрофон |
| `NativeBridge.swift` | `window.geregeNative.call(method, params)`-ийн хүлээн авагч |
| `ComputerControl.swift` | Дэлгэцийн агшин, хулгана, гар; гурван бодлого |
| `AuditLog.swift` | Үйлдэл бүрийн бүртгэл (`~/Library/Application Support/GeregeWork/audit.jsonl`) |
| `FolderAccess.swift` | Хэрэглэгчийн сонгосон ажлын хавтаснууд |
| `PowerManager.swift` | Системийг сэрүүн байлгах |
| `SettingsView.swift` | Ерөнхий тохиргоо, Аюулгүй байдлын төв |

## Холбоосын аргууд

| Арга | Параметр | Буцаах утга |
|---|---|---|
| `app.info` | — | `platform`, `version`, `computerName` |
| `notify` | `title`, `body` | `ok` |
| `power.keepAwake` | `on` | `on` |
| `folders.list` / `folders.pick` | — | `folders` |
| `computer.status` | — | `policy`, `accessibility`, `screenRecording` |
| `computer.screenshot` | — | `mimeType`, `base64`, `width`, `height` |
| `computer.click` | `x`, `y`, `double?` | `ok` |
| `computer.type` | `text` | `ok` |
| `computer.key` | `code`, `modifiers?` (`cmd`, `shift`, `alt`, `ctrl`) | `ok` |

## Аюулгүй байдлын дүрэм

- Холбоос зөвхөн тохируулсан серверийн (анхдагч нь `https://gerege.ai`) үндсэн хуудсанд хариулна.
- Компьютер удирдлагын анхдагч бодлого нь «Тухай бүр асуух». «Идэвхгүй» үед бүх үйлдлийг татгалзана.
- Үйлдэл бүр бүртгэлд орно. Бичсэн текстийн агуулгыг бүртгэлд хадгалахгүй, зөвхөн уртыг.
- Апп sandbox-гүй. Accessibility, дэлгэцийн бичлэгийн эрхийг macOS-ийн тохиргооноос олгоно.

## Хийгээгүй зүйл

- Вэб клиент `window.geregeNative`-ийг хараахан дууддаггүй. Сервер талын агентын хэрэгсэл
  (`computer_*`) ба клиентийн дуудлага дараагийн алхам.
- Орон нутгийн `librechat-code` worker-ийг багцлаагүй.
- Гарын үсэг, notarization, автомат шинэчлэл байхгүй.
- Глобал товчлол, Quick Ask, аппын агшин байхгүй.
