#!/usr/bin/env bash
# Render the demo tapes.
#
#   ./demos/run.sh                # every tape in demos/tapes
#   ./demos/run.sh better-commits # one tape by name
#
# Each tape is self-contained: it rebuilds a sandbox git repository before it
# starts, so a render can be replayed as many times as you like. Videos land in
# demos/out/ (mp4 + gif), which git ignores.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

command -v vhs >/dev/null || {
  echo "vhs is not installed: https://github.com/charmbracelet/vhs#installation" >&2
  exit 1
}
command -v ffmpeg >/dev/null || {
  echo "ffmpeg is required by vhs: https://ffmpeg.org" >&2
  exit 1
}

mkdir -p demos/out
shopt -s nullglob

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

for tape in "${tapes[@]}"; do
  echo "▸ rendering $tape"
  vhs "$tape"
done

echo
echo "done:"
for file in demos/out/*; do
  echo "  $ROOT/$file ($(du -h "$file" | cut -f1))"
done
