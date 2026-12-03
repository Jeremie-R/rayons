#!/bin/sh
# Regenerates the README screenshots from the demo's made-up data, with the system WebKit
# (macOS only). Needs the dev server running: `bun run dev` (http://localhost:5175), or pass
# another address: ./run.sh http://localhost:5176
set -e
cd "$(dirname "$0")"
BASE="${1:-http://localhost:5175}"
OUT="$(mktemp -d)"

node plan.mjs "$OUT" "$BASE"
swift shoot.swift "$OUT/desktop.json"
swift shoot.swift "$OUT/phone.json"

cp hero.html "$OUT/"
printf '{"width":1200,"height":760,"quality":0.9,"outDir":"%s","steps":[{"url":"file://%s/hero.html","wait":1,"shot":"hero.jpg"}]}' "$OUT" "$OUT" >"$OUT/hero.json"
swift shoot.swift "$OUT/hero.json"

DEST=../../docs/screenshots
mkdir -p "$DEST"
for f in "$OUT"/*.jpg; do
  name=$(basename "$f")
  case "$name" in
    hero.jpg) width=1800 ;;
    desktop-*) width=1600 ;;
    *) width=540 ;;
  esac
  sips --resampleWidth "$width" -s formatOptions 80 "$f" --out "$DEST/$name" >/dev/null
done
rm -rf "$OUT"
echo "Screenshots written to docs/screenshots"
