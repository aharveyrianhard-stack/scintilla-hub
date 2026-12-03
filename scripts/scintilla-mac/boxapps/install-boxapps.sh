#!/bin/bash
# Puts the ten box apps on THIS Mac and asks for permission once per box (macOS shows its own question; the Allow click is Alan's).
cd "$(dirname "$0")/../build-boxapps" || exit 1; B="$HOME/Library/Application Support/Scintilla/boxes"; mkdir -p "$B"
LS=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
for a in *.app; do [ -n "$1" ] && [ "$a" != "$1.app" ] && continue; rsync -a --delete "$a/" "$B/$a/"; "$LS" -f "$B/$a"; open -g "$B/$a"; sleep 2; done
