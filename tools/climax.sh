#!/usr/bin/env bash
# Every style's climax held at its height (`&climax=1`), for checking by eye that none hides the
# board (2026-12-02): what a climax draws at the screen's edges is opaque only in the margin beyond
# the board, and faint over it (`render/climaxCover.ts`). On a campaign level's map by default,
# whose land runs to the map's edge, where a cover shows; MODE=versus for a match of four.
#
#   npm run dev -w @bollfort/client            # in another terminal, or BASE=...
#   tools/climax.sh [outdir] [style...]       # every style by default; SUPPORTER=1 adds the
#                                             # supporter package's, where it is checked out
#
# A contact sheet of them all, `sheet.png`, where ImageMagick's `montage` is installed. Uses
# Playwright through npx at the version screenshots.sh does, for the browser cached here.
set -euo pipefail

OUT=${1:-/tmp/climax}
shift || true
BASE=${BASE:-http://localhost:5173}
MODE=${MODE:-campaign}
mkdir -p "$OUT"

STYLES=(flat pixel night cyberpunk blueprint parchment bricks glass chocolate halloween sakura
  oktoberfest opera office undersea electric cartoon christmas noir sports pirates anime mythology
  wildwest)
SUPPORTER_STYLES=(carnivora chess deepspace egypt manuscript petridish skyislands steampunk subway
  volcano)
EXTRA=""
if [[ "${SUPPORTER:-0}" == 1 ]]; then
  STYLES+=("${SUPPORTER_STYLES[@]}")
  EXTRA="&supporter=1"
fi
if [[ $# -gt 0 ]]; then STYLES=("$@"); fi

if [[ "$MODE" == versus ]]; then
  PAGE="$BASE/?autostart=1&players=4&seed=7&snapshot=build&round=2"
else
  PAGE="$BASE/?campaign=1&level=1&difficulty=normal&snapshot=build"
fi

shot() {
  local style=$1
  # The build phase a few seconds in, under its banner's end; the climax is held all the same.
  (cd /tmp && npx -y "playwright@${PLAYWRIGHT:-1.63.0}" screenshot --viewport-size "1400,900" \
    --wait-for-selector '#app > *' --wait-for-timeout 6000 \
    "$PAGE&style=$style&climax=1$EXTRA" "$OUT/$style.png" >/dev/null 2>&1 &&
    echo "$OUT/$style.png") || echo "failed: $style" >&2
}

# Four at a time: each is a browser rendering a match.
for style in "${STYLES[@]}"; do
  shot "$style" &
  while [[ $(jobs -r | wc -l) -ge 4 ]]; do wait -n; done
done
wait

if command -v montage >/dev/null; then
  files=()
  for style in "${STYLES[@]}"; do [[ -f "$OUT/$style.png" ]] && files+=("$OUT/$style.png"); done
  montage "${files[@]}" -tile 6x -geometry 466x300+4+4 -title "climax ($MODE)" -label '%t' \
    "$OUT/sheet.png" 2>/dev/null || montage "${files[@]}" -tile 6x -geometry 466x300+4+4 \
    "$OUT/sheet.png"
  echo "$OUT/sheet.png"
fi
