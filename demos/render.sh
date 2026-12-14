#!/usr/bin/env bash
# The demo video, from one command:
#
#   VHS records demos/tapes/better-commits.tape   ->  demos/remotion/public/terminal.mp4
#   Remotion puts it in a terminal window on the background image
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
CLIP="$PUBLIC/terminal.mp4"
COMPOSITION="BetterCommitsDemo"
FPS=30

for tool in vhs ffprobe node; do
  command -v "$tool" >/dev/null || {
    echo "$tool is required: https://github.com/charmbracelet/vhs#installation" >&2
    exit 1
  }
done

mkdir -p "$PUBLIC" "$REMOTION/out" demos/out

echo "▸ recording demos/tapes/better-commits.tape"
vhs demos/tapes/better-commits.tape

# Length and size come off the clip that was just recorded, so the composition follows the tape: a
# longer run, or a bigger font, needs no edit in Demo.tsx.
duration=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$CLIP")
read -r terminal_width terminal_height <<<"$(ffprobe -v error -select_streams v -show_entries stream=width,height -of csv=p=0 "$CLIP" | tr ',' ' ')"
frames=$(awk -v d="$duration" -v fps="$FPS" 'BEGIN { printf "%d", d * fps + 0.5 }')
echo "▸ clip is ${terminal_width}x${terminal_height}, ${frames} frames"

if [ ! -d "$REMOTION/node_modules" ]; then
  echo "▸ installing Remotion"
  (cd "$REMOTION" && npm install --no-audit --no-fund)
fi

echo "▸ rendering $COMPOSITION"
(cd "$REMOTION" && npx remotion render "$COMPOSITION" out/demo.mp4 \
  --props "{\"durationInFrames\": ${frames}, \"terminalWidth\": ${terminal_width}, \"terminalHeight\": ${terminal_height}}")

cp "$REMOTION/out/demo.mp4" demos/out/better-commits-remotion.mp4

echo
echo "done: $ROOT/demos/out/better-commits-remotion.mp4 ($(du -h demos/out/better-commits-remotion.mp4 | cut -f1))"
