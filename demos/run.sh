#!/usr/bin/env bash
# Render the demo tapes.
#
#   ./demos/run.sh                # every tape in demos/tapes
#   ./demos/run.sh better-commits # one tape by name
#
# Each tape is self-contained: it rebuilds a sandbox git repository before it
# starts, so a render can be replayed as many times as you like. finished files
# land in demos/out/ (mp4 + webm), which git ignores.
#
# The background is this script's job, not the tape's: a tape records the
# terminal window on a flat magenta screen, this keys that screen out and drops
# the window onto the gradient. So the same recording can be re-backgrounded
# without re-recording:
#
#   BACKGROUND_FROM=#11111b BACKGROUND_TO=#4c3a7a ./demos/run.sh
#   BACKGROUND=solid BACKGROUND_FROM=#1e1e2e ./demos/run.sh
#   BACKGROUND=none ./demos/run.sh            # keep the tape's own flat margin
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BACKGROUND="${BACKGROUND:-gradient}"
BACKGROUND_FROM="${BACKGROUND_FROM:-#1e1e2e}"
BACKGROUND_TO="${BACKGROUND_TO:-#3b2e58}"
# Degrees: 0 is left to right, 45 is top-left to bottom-right.
GRADIENT_ANGLE="${GRADIENT_ANGLE:-35}"
FRAME_WIDTH="${FRAME_WIDTH:-1920}"
FRAME_HEIGHT="${FRAME_HEIGHT:-1080}"

# These three describe the window a tape draws, and have to match the tape:
# `Set Margin` and `Set BorderRadius`. The inset eats the antialiased edge
# between the window and the magenta, which would otherwise show as a pink line.
WINDOW_MARGIN="${WINDOW_MARGIN:-48}"
WINDOW_RADIUS="${WINDOW_RADIUS:-12}"
MASK_INSET="${MASK_INSET:-2}"

command -v vhs >/dev/null || {
  echo "vhs is not installed: https://github.com/charmbracelet/vhs#installation" >&2
  exit 1
}
command -v ffmpeg >/dev/null || {
  echo "ffmpeg is required by vhs: https://ffmpeg.org" >&2
  exit 1
}

RAW_DIR="demos/out/.raw"
BACKGROUND_PNG="$RAW_DIR/background.png"
mkdir -p "$RAW_DIR"
shopt -s nullglob

# The gradient (or flat colour) the window sits on, as a single frame we reuse.
gradient_ends() {
  local angle="$1" x1 y1
  # x1/y1 fall outside the frame so the two colours land on opposite corners.
  x1=$(awk -v a="$angle" -v w="$FRAME_WIDTH" 'BEGIN { printf "%d", w * cos(a * 3.14159265 / 180) }')
  y1=$(awk -v a="$angle" -v h="$FRAME_HEIGHT" 'BEGIN { printf "%d", h * sin(a * 3.14159265 / 180) }')
  echo "$x1:$y1"
}

build_background() {
  local source
  if [ "$BACKGROUND" = "solid" ]; then
    source="color=c=${BACKGROUND_FROM}:s=${FRAME_WIDTH}x${FRAME_HEIGHT}:d=1"
  else
    local ends
    ends="$(gradient_ends "$GRADIENT_ANGLE")"
    source="gradients=s=${FRAME_WIDTH}x${FRAME_HEIGHT}:c0=${BACKGROUND_FROM}:c1=${BACKGROUND_TO}:x0=0:y0=0:x1=${ends%:*}:y1=${ends#*:}:d=1"
  fi
  ffmpeg -y -v error -f lavfi -i "$source" -frames:v 1 "$BACKGROUND_PNG"
}

# A rounded rectangle, as the alpha channel of the window.
build_mask() {
  local raw_w="$1" raw_h="$2" mask="$3"
  local m=$((WINDOW_MARGIN + MASK_INSET))
  local r="$WINDOW_RADIUS"
  local x0="$m" y0="$m"
  local x1=$((raw_w - m)) y1=$((raw_h - m))
  local tl=$((m + r)) br_x=$((raw_w - m - r)) br_y=$((raw_h - m - r))
  local rr=$((r * r))

  local expr
  expr="if(gte(X,${x0})*lt(X,${x1})*gte(Y,${y0})*lt(Y,${y1})"
  expr+=",if(lt(X,${tl})*lt(Y,${tl}),if(lte((X-${tl})*(X-${tl})+(Y-${tl})*(Y-${tl}),${rr}),255,0)"
  expr+=",if(gte(X,${br_x})*lt(Y,${tl}),if(lte((X-${br_x})*(X-${br_x})+(Y-${tl})*(Y-${tl}),${rr}),255,0)"
  expr+=",if(lt(X,${tl})*gte(Y,${br_y}),if(lte((X-${tl})*(X-${tl})+(Y-${br_y})*(Y-${br_y}),${rr}),255,0)"
  expr+=",if(gte(X,${br_x})*gte(Y,${br_y}),if(lte((X-${br_x})*(X-${br_x})+(Y-${br_y})*(Y-${br_y}),${rr}),255,0)"
  expr+=",255))))"
  expr+=",0)"

  ffmpeg -y -v error -f lavfi -i "color=c=black:s=${raw_w}x${raw_h}:d=1" -frames:v 1 \
    -vf "format=gray,geq=lum='${expr}':cb=128:cr=128" "$mask"
}

if [ "$#" -gt 0 ]; then
  tapes=()
  for name in "$@"; do
    tape="demos/tapes/${name%.tape}.tape"
    [ -f "$tape" ] || {
      echo "no such tape: $tape" >&2
      exit 1
    }
    tapes+=("$tape")
  done
else
  tapes=(demos/tapes/*.tape)
fi

if [ "$BACKGROUND" != "none" ]; then
  echo "▸ background: $BACKGROUND ${BACKGROUND_FROM} → ${BACKGROUND_TO}"
  build_background
fi

for tape in "${tapes[@]}"; do
  name="$(basename "$tape" .tape)"
  raw="$RAW_DIR/$name.mp4"
  mp4="demos/out/$name.mp4"
  webm="demos/out/$name.webm"

  echo "▸ recording $tape"
  vhs "$tape"

  if [ "$BACKGROUND" = "none" ]; then
    echo "▸ background: none, keeping the tape's own margin colour"
    cp "$raw" "$mp4"
  else
    raw_w=$(ffprobe -v error -select_streams v -show_entries stream=width -of csv=p=0 "$raw")
    raw_h=$(ffprobe -v error -select_streams v -show_entries stream=height -of csv=p=0 "$raw")
    mask="$RAW_DIR/$name-mask.png"
    build_mask "$raw_w" "$raw_h" "$mask"

    ffmpeg -y -v error \
      -loop 1 -i "$BACKGROUND_PNG" \
      -i "$raw" \
      -i "$mask" \
      -filter_complex "[1:v]format=rgb24[win];[2:v]format=gray[mask];[win][mask]alphamerge[window];[0:v][window]overlay=(W-w)/2:(H-h)/2:shortest=1,format=yuv420p[out]" \
      -map "[out]" -c:v libx264 -crf 18 -preset slow -movflags +faststart \
      "$mp4"
  fi

  echo "▸ encoding $webm"
  ffmpeg -y -v error -i "$mp4" -c:v libvpx-vp9 -crf 32 -b:v 0 -row-mt 1 -an "$webm"
done

echo
echo "done:"
for file in demos/out/*.mp4 demos/out/*.webm; do
  echo "  $ROOT/$file ($(du -h "$file" | cut -f1))"
done
