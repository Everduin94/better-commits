#!/usr/bin/env bash
# The styled demo video, from one command:
#
#   VHS records the session as a PNG sequence on a magenta screen
#     -> ffmpeg keys the magenta out into an alpha WebM
#       -> Remotion composites that into the window on a background image
#
#   ./demos/render.sh
#
# Output: demos/out/better-commits-remotion.mp4 (and demos/remotion/out/demo.mp4).
#
# Remotion needs its own dependencies once:  (cd demos/remotion && npm install)
# VHS needs vhs + ttyd + ffmpeg:             sudo pacman -S vhs ttyd ffmpeg
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

REMOTION="demos/remotion"
PUBLIC="$REMOTION/public"
BUILD="$REMOTION/.build"
COMPOSITION="BetterCommitsDemo"

# Compositing constants: the magenta the tape paints its background with, and how wide a band around
# it counts as background. Raise the similarity if any fringe survives; raise the blend for softer edges.
KEY_COLOR="${KEY_COLOR:-0xFF00FF}"
KEY_SIMILARITY="${KEY_SIMILARITY:-0.25}"
KEY_BLEND="${KEY_BLEND:-0.1}"

for tool in vhs ffmpeg node; do
  command -v "$tool" >/dev/null || {
    echo "$tool is required: https://github.com/charmbracelet/vhs#installation" >&2
    exit 1
  }
done

mkdir -p "$BUILD/tmp" "$PUBLIC" "$REMOTION/out" demos/out

echo "▸ recording demos/remotion/terminal.tape"
rm -rf frames
# VHS writes a frame sequence into a directory it creates under the working directory, and only if its
# temp directory is on the same filesystem: it moves each frame into place and drops the error when
# that move crosses devices, which on this machine is /tmp -> /home. Hence TMPDIR below, and the plain
# `frames/` path in the tape.
TMPDIR="$ROOT/$BUILD/tmp" vhs "$REMOTION/terminal.tape"

rm -rf "$BUILD/frames"
mv frames "$BUILD/frames"

recorded=$(ls "$BUILD/frames" | grep -c 'frame-text-' || true)

echo "▸ keying $KEY_COLOR out of $recorded frames"
# From the lossless frames, not an mp4: 4:2:0 chroma subsampling smears magenta a pixel into every
# glyph edge, which is exactly the pink halo this step exists to avoid.
ffmpeg -y -v error \
  -framerate 30 -i "$BUILD/frames/frame-text-%05d.png" \
  -framerate 30 -i "$BUILD/frames/frame-cursor-%05d.png" \
  -filter_complex "[0:v][1:v]overlay=format=auto,format=rgba,colorkey=${KEY_COLOR}:${KEY_SIMILARITY}:${KEY_BLEND},format=yuva420p" \
  -c:v libvpx-vp9 -auto-alt-ref 0 -b:v 0 -crf 20 -row-mt 1 \
  "$PUBLIC/terminal.webm"

if [ ! -d "$REMOTION/node_modules" ]; then
  echo "▸ installing Remotion"
  (cd "$REMOTION" && npm install --no-audit --no-fund)
fi

echo "▸ rendering $COMPOSITION"
# The composition length comes from the clip that was just keyed, so a re-recorded tape that runs a
# few frames longer or shorter still renders end to end.
(cd "$REMOTION" && npx remotion render "$COMPOSITION" out/demo.mp4 \
  --props "{\"durationInFrames\": ${recorded}}")

cp "$REMOTION/out/demo.mp4" demos/out/better-commits-remotion.mp4

echo
echo "done:"
echo "  $ROOT/demos/out/better-commits-remotion.mp4 ($(du -h demos/out/better-commits-remotion.mp4 | cut -f1))"
