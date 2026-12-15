// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "GeregeWork",
    platforms: [.macOS(.v14)],
    targets: [
        .executableTarget(
            name: "GeregeWork",
            path: "Sources/GeregeWork"
        )
    ]
)
