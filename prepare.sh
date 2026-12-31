#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
sha256sum -c audio-bank.sha256
mkdir -p dist tools
cp app.js engine.js wake.js pwa.js style.css index.html credits.html pitch-audit.html manifest.webmanifest icon-192.png icon-512.png dist/
cp build-sw.py pitch_audit.py tools/
unzip -oq audio-bank.zip -d dist
python3 tools/build-sw.py
