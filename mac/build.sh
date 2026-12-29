#!/bin/sh
# Builds HairAct.app and installs it in /Applications. The app runs the code and models in this folder.
set -e
cd "$(dirname "$0")"
ROOT="$(cd .. && pwd)"
[ -d "$ROOT/frontend/out" ] || (cd "$ROOT/frontend" && npm install && npm run build)
APP=build/HairAct.app
rm -rf build && mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" build/icon.iconset
swiftc -O HairAct.swift -o "$APP/Contents/MacOS/HairAct"
"$ROOT/backend/.venv/bin/python" icon.py && mv icon.png build/
for s in 16 32 128 256 512; do
  sips -z $s $s build/icon.png --out build/icon.iconset/icon_${s}x${s}.png >/dev/null
  sips -z $((s*2)) $((s*2)) build/icon.png --out build/icon.iconset/icon_${s}x${s}@2x.png >/dev/null
done
iconutil -c icns build/icon.iconset -o "$APP/Contents/Resources/icon.icns"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>HairAct</string>
  <key>CFBundleIdentifier</key><string>local.hairact.app</string>
  <key>CFBundleExecutable</key><string>HairAct</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSCameraUsageDescription</key><string>HairAct shows hairstyles on your live camera view. Video stays on this Mac.</string>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>HairActRoot</key><string>$ROOT</string>
</dict></plist>
PLIST
codesign --force -s - "$APP"
rm -rf /Applications/HairAct.app && cp -R "$APP" /Applications/
echo "Installed /Applications/HairAct.app"
