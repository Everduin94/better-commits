# Demo recordings

Terminal demos are written as [VHS](https://github.com/charmbracelet/vhs) tapes, so a demo is
reproducible instead of a one-off screen recording. Each tape rebuilds a throwaway git repository
before it starts, so replays do not drift.

```
demos/
  run.sh              # render every tape, or the ones you name
  render.sh           # the styled video: vhs -> ffmpeg key -> Remotion
  tapes/*.tape        # one file per demo, this is where you edit
  tapes/parts/        # the keystrokes both tapes share
  lib/sandbox.sh      # the disposable repo the tapes commit into
  remotion/           # the composition that styles the recording
  out/                # rendered mp4 + webm, ignored by git
```

## Setup

VHS needs `ffmpeg` and `ttyd` (`ttyd` ships with the pacman/brew packages):

```sh
sudo pacman -S vhs ffmpeg ttyd   # or: brew install vhs ffmpeg ttyd
```

## Render

From the repository root:

```sh
./demos/run.sh                # all tapes
./demos/run.sh better-commits # one tape
```

Or `npm run demo`. The finished files are printed at the end and land in `demos/out/`:

```
demos/out/better-commits.mp4
demos/out/better-commits.webm
```

## Background

The recording and the background are separate things. A tape draws the terminal window — rounded
corners, a window bar — on a flat magenta screen, and `run.sh` keys that screen out and drops the
window on whatever background it was given. Nothing about the video's background is baked into the
tape, so it can be changed without re-recording:

```sh
./demos/run.sh better-commits                                   # the default, #1e1e2e → #3b2e58
BACKGROUND_FROM=#11111b BACKGROUND_TO=#4c3a7a ./demos/run.sh
GRADIENT_ANGLE=90 ./demos/run.sh                                # top to bottom instead of diagonal
BACKGROUND=solid BACKGROUND_FROM=#1e1e2e ./demos/run.sh         # one flat colour
BACKGROUND=none ./demos/run.sh                                  # keep the tape's own magenta screen
FRAME_WIDTH=1280 FRAME_HEIGHT=720 ./demos/run.sh                # smaller canvas
```

What VHS itself gives you, if you would rather do it in the tape:

| Setting                                                    | What it does                                                                      |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `Set Margin <px>`                                          | room around the window                                                            |
| `Set MarginFill "#rrggbb"`                                 | the colour (or a `.png`, in recent builds) in that room — one colour, no gradient |
| `Set BorderRadius <px>`                                    | rounded window corners                                                            |
| `Set WindowBar Colorful\|ColorfulRight\|Rings\|RingsRight` | traffic lights, macOS style                                                       |
| `Set WindowBarSize <px>`                                   | height of that bar                                                                |
| `Set Padding <px>`                                         | room between the window edge and the text                                         |
| `Set Theme "<name>"`                                       | `vhs themes` lists them; the terminal's own colours                               |
| `Set Columns`/`Set Rows`                                   | the terminal size in character cells                                              |

A gradient is the one thing VHS cannot draw, which is why `run.sh` composites it with `ffmpeg`.
If you change `Set Margin` or `Set BorderRadius` in a tape, change `WINDOW_MARGIN` /
`WINDOW_RADIUS` in `run.sh` to match — they have to agree for the mask to line up.

## Add a demo

Copy a tape in `demos/tapes/`, keep the `Set ...` block at the top (settings after a non-setting
command are ignored), and rebuild the sandbox state you need in `lib/sandbox.sh`, or in a hidden
section of the tape:

```elixir
Hide
Type "bash demos/lib/sandbox.sh"
Enter
Sleep 2s
Show
```

`demos/lib/sandbox.sh` prints the path of a fresh repo at `/tmp/better-commits-vhs/repo` and puts a
`bcommits` shim for this checkout on `/tmp/better-commits-vhs/bin`, so a tape can run the built CLI
the same way a user would:

```elixir
Type "cd /tmp/better-commits-vhs/repo"
Enter
Type "export PATH=/tmp/better-commits-vhs/bin:$PATH"
Enter
```

The shim runs `dist/`, so run `npm run build` (the sandbox script does it for you when `dist/` is
missing) if you want to record work in progress.

## The styled video (Remotion)

`run.sh` gives you the terminal, plain. `render.sh` gives you the production version: the recording
keyed to transparency, sitting in a floating window with a title bar, a shadow and a frosted
background, on a photo, with a camera that drifts and pushes in on the commit preview.

```sh
./demos/render.sh        # ~3 minutes, writes demos/out/better-commits-remotion.mp4
```

Three steps, one command:

1. **`remotion/terminal.tape`** records the same session on a flat `#ff00ff` screen, as a PNG
   sequence (`frame-text-*.png`, plus `frame-cursor-*.png`, which VHS keeps separate). No margin, no
   border radius, no window bar: Remotion draws all of that.
2. **ffmpeg** overlays the two layers, keys `#ff00ff` out with `colorkey`, and encodes an alpha WebM.
   Lossless frames, not an mp4: 4:2:0 chroma subsampling smears magenta a pixel into every glyph edge
   and leaves a pink halo. Tune with `KEY_SIMILARITY` and `KEY_BLEND`.
3. **Remotion** composites the clip into the window. Everything you would change is a constant at
   the top of `remotion/src/Demo.tsx`:

   | Constant           | What it does                                                                             |
   | ------------------ | ---------------------------------------------------------------------------------------- |
   | `STYLE.background` | the photo, how much it is dimmed, how much it is blurred                                 |
   | `STYLE.window`     | radius, border, shadow, glass fill, backdrop blur, title bar and its dots                |
   | `STYLE.terminal`   | the clip and the width it is drawn at (native 1458px, so the text stays sharp)           |
   | `STYLE.intro`      | how the window arrives (a `spring`, 22 frames)                                           |
   | `CAMERA`           | one `{ startFrame, endFrame, scale, x, y }` per beat; `y` pushes the window up the frame |

   The composition takes its length from the clip (`render.sh` passes the recorded frame count), so a
   re-recorded tape that runs a few frames longer still renders end to end.

`cd demos/remotion && npx remotion studio` previews it with the timeline; `npm run still` renders a
single frame.

Two things that will bite:

- VHS writes a frame sequence **only** into a directory it creates under the working directory, and
  only when its temp directory is on the same filesystem — it moves each frame into place and drops the
  error when that move crosses devices (here `/tmp` is tmpfs, `/home` is btrfs). Hence `Output frames/`
  in the tape, and `TMPDIR` pointed inside the repo in `render.sh`.
- `colorkey` on a chain that has gone through `overlay` needs `overlay=format=auto`; the default YUV
  conversion there turns every glyph edge magenta again.

The background photo is from [Unsplash](https://unsplash.com) (free to use). Swap `remotion/public/bg.jpg`
and the size is `object-fit: cover`, so any photo works.
