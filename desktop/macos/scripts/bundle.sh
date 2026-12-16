#!/bin/sh
# Builds a release binary and wraps it in "Gerege Work.app" (unsigned).
# Run on macOS 14+ with Xcode command line tools, from desktop/macos:  sh scripts/bundle.sh
set -eu
cd "$(dirname "$0")/.."

# Newer macOS SDKs make SwiftUI's @State a macro, and Command Line Tools ship without its plugin.
# Borrow the plugin from Xcode when it is installed, so the build works without switching toolchains.
set --
plugins="$(xcode-select -p 2>/dev/null || true)/Platforms/MacOSX.platform/Developer/usr/lib/swift/host/plugins"
[ -f "$plugins/libSwiftUIMacros.dylib" ] || plugins=/Applications/Xcode.app/Contents/Developer/Platforms/MacOSX.platform/Developer/usr/lib/swift/host/plugins
if [ -f "$plugins/libSwiftUIMacros.dylib" ]; then
  set -- -Xswiftc -plugin-path -Xswiftc "$plugins"
fi

swift build -c release "$@"
APP="build/Gerege Work.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$(swift build -c release "$@" --show-bin-path)/GeregeWork" "$APP/Contents/MacOS/GeregeWork"
cp Resources/Info.plist "$APP/Contents/Info.plist"
# Ad-hoc signature so macOS remembers the Accessibility and Screen Recording grants between launches.
codesign --force --sign - "$APP"
echo "Built: $APP"
