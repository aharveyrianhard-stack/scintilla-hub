#!/bin/bash
# Builds the ten box apps into build-boxapps/. Build ONCE: they are ad-hoc signed, so a rebuilt app may have to be allowed again on each Mac.
# Install: boxapps/install-boxapps.sh (this Mac). The iMac gets the same folder, then one Allow per box there.
set -e; cd "$(dirname "$0")"; OUT=../build-boxapps; rm -rf "$OUT"; mkdir -p "$OUT"
I="${ICONS:-/Users/alanharvey/SCINTILLA 0.5/_worktrees/station-phone-neon-boxes-20261128/notify/b}"
T=$(mktemp -d); swiftc -O -o "$T/Box" Box.swift -framework AppKit -framework UserNotifications
while IFS='|' read -r slug name; do
  A="$OUT/$name.app"; mkdir -p "$A/Contents/MacOS" "$A/Contents/Resources"; cp "$T/Box" "$A/Contents/MacOS/Box"
  cat > "$A/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>$name</string><key>CFBundleDisplayName</key><string>$name</string>
<key>CFBundleIdentifier</key><string>com.scintilla.notify.$slug</string><key>CFBundleExecutable</key><string>Box</string>
<key>CFBundleIconFile</key><string>AppIcon</string><key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string><key>CFBundleVersion</key><string>1</string>
<key>LSUIElement</key><true/><key>LSMinimumSystemVersion</key><string>13.0</string><key>ScintillaBox</key><string>$slug</string>
</dict></plist>
P
  S="$T/$slug.iconset"; mkdir -p "$S"
  python3 - "$I/n-$slug/icon-512.png" "$S" <<'P'
import sys
from PIL import Image, ImageDraw
src = Image.open(sys.argv[1]).convert('RGB'); w = src.width
src = src.crop((24, 24, w - 24, w - 24)).resize((824, 824), Image.LANCZOS)          # the drawing fills the icon, as on the phone
m = Image.new('L', (3296, 3296), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, 3295, 3295), radius=744, fill=255); m = m.resize((824, 824), Image.LANCZOS)
full = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0)); full.paste(src, (100, 100), m)   # Apple's icon grid: 824 inside 1024
for n in (16, 32, 128, 256, 512):
    full.resize((n, n), Image.LANCZOS).save(f'{sys.argv[2]}/icon_{n}x{n}.png'); full.resize((2*n, 2*n), Image.LANCZOS).save(f'{sys.argv[2]}/icon_{n}x{n}@2x.png')
P
  iconutil -c icns "$S" -o "$A/Contents/Resources/AppIcon.icns"; codesign --force --sign - "$A" 2>/dev/null; echo "built $name"
done <<'L'
tape|TAPE
ai|AI BUILD
macro|MACRO
earnings|EARNINGS
world|ASIA · EU
flash|FLASH
research|RESEARCH
press|PRESS
home|HOME
urth|URTH
L
