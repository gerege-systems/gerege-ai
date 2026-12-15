#!/bin/sh
# Builds a release binary and wraps it in "Gerege Work.app" (unsigned).
# Run on macOS 14+ with Xcode command line tools, from desktop/macos:  sh scripts/bundle.sh
set -eu
cd "$(dirname "$0")/.."
swift build -c release
APP="build/Gerege Work.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$(swift build -c release --show-bin-path)/GeregeWork" "$APP/Contents/MacOS/GeregeWork"
cp Resources/Info.plist "$APP/Contents/Info.plist"
# Ad-hoc signature so macOS remembers the Accessibility and Screen Recording grants between launches.
codesign --force --sign - "$APP"
echo "Built: $APP"
