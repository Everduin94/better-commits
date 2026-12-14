#!/usr/bin/env bash
# The styled demo video, from one command:
#
#   VHS records the terminal session      ->  demos/remotion/public/terminal.mp4
#   Remotion puts it in the window, on the background image, with the camera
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
COMPOSITION="BetterCommitsDemo"
FPS=30

for tool in vhs ffmpeg ffprobe node; do
  command -v "$tool" >/dev/null || {
    echo "$tool is required: https://github.com/charmbracelet/vhs#installation" >&2
    exit 1
  }
done

mkdir -p "$PUBLIC" "$REMOTION/out" demos/out

echo "▸ recording demos/remotion/terminal.tape"
vhs "$REMOTION/terminal.tape"

# Length and size come from the clip that was just recorded, so the composition follows the tape: a
# longer run, or a bigger font, needs no edit in Demo.tsx.
duration=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$PUBLIC/terminal.mp4")
read -r terminal_width terminal_height <<<"$(ffprobe -v error -select_streams v -show_entries stream=width,height -of csv=p=0 "$PUBLIC/terminal.mp4" | tr ',' ' ')"
recorded=$(awk -v d="$duration" -v fps="$FPS" 'BEGIN { printf "%d", d * fps + 0.5 }')
echo "▸ clip is ${terminal_width}x${terminal_height}, ${duration}s, ${recorded} frames"

if [ ! -d "$REMOTION/node_modules" ]; then
  echo "▸ installing Remotion"
  (cd "$REMOTION" && npm install --no-audit --no-fund)
fi

echo "▸ rendering $COMPOSITION"
(cd "$REMOTION" && npx remotion render "$COMPOSITION" out/demo.mp4 \
  --props "{\"durationInFrames\": ${recorded}, \"terminalWidth\": ${terminal_width}, \"terminalHeight\": ${terminal_height}}")

cp "$REMOTION/out/demo.mp4" demos/out/better-commits-remotion.mp4

echo
echo "done:"
echo "  $ROOT/demos/out/better-commits-remotion.mp4 ($(du -h demos/out/better-commits-remotion.mp4 | cut -f1))"
