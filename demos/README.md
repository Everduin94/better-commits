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

`run.sh` gives you the terminal, plain. `render.sh` gives you the version for the readme: the same
recording in an opaque terminal window — title bar, rounded corners, hairline border, shadow — on the
Kanagawa wallpaper, in the Kanagawa palette. Nothing moves: the window is placed once and the only
thing that changes is what the terminal prints.

```sh
./demos/render.sh        # ~3 min, writes demos/out/better-commits-remotion.mp4
```

Two steps, one command:

1. **`remotion/terminal.tape`** records the session at `FontSize 22` on 108 columns — as large as fits
   in a 1920x1080 frame without scaling the clip — with no margin, no border radius and no window bar.
   The clip is opaque, in the Kanagawa palette (`colors.toml` from the Omarchy theme, written out as a
   `Set Theme {json}`), on Kanagawa's own background.
2. **Remotion** puts it in the window. Everything you would change is a constant at the top of
   `remotion/src/Demo.tsx`:

   | Constant           | What it does                                                                     |
   | ------------------ | -------------------------------------------------------------------------------- |
   | `STYLE.background` | the photo, how much it is dimmed, how much it is blurred                         |
   | `STYLE.window`     | radius, border, shadow, glass fill and blur, the rim padding, title bar and dots |
   | `STYLE.terminal`   | the clip and the size it is drawn at                                             |
   | `STYLE.vignette`   | the inset shadow over the whole frame                                            |

   The clip's size and length are passed in by `render.sh`, measured off the file it just recorded
   (`--props`), so changing the tape's font size or timing needs no edit in `Demo.tsx` and the video is
   never trimmed or held.

`cd demos/remotion && npx remotion studio` previews it with the timeline; `npm run still` renders a
single frame.

**Why the recording is not keyed to transparency.** It was, and it looked worse: keying a terminal to
alpha erodes the anti-aliased edge of every glyph, so thin text loses pixels and every edge drags
toward the key colour — pink edges on grey text, and colours that no longer match the app. The window
is a frame around an opaque terminal instead: the photo shows around it and in the title bar and rim,
and the text is exactly the colour Catppuccin Mocha draws. Two things that bit during that attempt, if
it is ever retried: VHS writes a frame sequence only into a directory it creates under the working
directory and only when its temp dir is on the same filesystem, and `colorkey` after `overlay` needs
`overlay=format=auto` or the default YUV conversion turns glyph edges magenta.

The background is Hokusai's _Great Wave off Kanagawa_ — the wallpaper that ships with Omarchy's
`kanagawa` theme (`/usr/share/omarchy/themes/kanagawa/backgrounds/1-kanagawa.jpg`), public domain, kept
at `remotion/public/bg.jpg`. Swap that file for any image: it is `object-fit: cover`, so the size does
not matter.
