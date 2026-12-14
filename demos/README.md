# Demo video

The video in the readme is recorded and rendered from code, so it can be re-made after any prompt
change.

```
demos/
  render.sh              # the whole pipeline: vhs -> Remotion
  tapes/better-commits.tape   # the session: keystrokes, settings, palette
  lib/sandbox.sh         # the throwaway repo the tape commits into
  remotion/              # the composition that frames the recording
  out/                   # the finished mp4, ignored by git
```

## Render

VHS needs `ffmpeg` and `ttyd` (`ttyd` ships with the vhs package); Remotion needs its own
dependencies once:

```sh
sudo pacman -S vhs ttyd ffmpeg      # or: brew install vhs ttyd ffmpeg
cd demos/remotion && npm install    # once; render.sh does it for you if you skip it
```

Then, from the repository root:

```sh
./demos/render.sh                   # or: npm run demo
```

It takes about two minutes and writes `demos/out/better-commits-remotion.mp4` — 1920x1080, 30fps, no
audio.

## How it works

1. **`tapes/better-commits.tape`** runs `lib/sandbox.sh`, which builds a throwaway git repository at
   `/tmp/better-commits-vhs/repo` with one unstaged change and a `bcommits` shim for this checkout —
   so every replay starts from the same state — then types the real session: stage files, commit type,
   scope, ticket, title, body, footer, confirm, `git log -1 --stat`.
   The tape records the terminal and nothing else: no margin, no window bar, `Padding 0`, in the
   Kanagawa palette, at `FontSize 24` on 108 columns — the largest text whose window still leaves a
   margin in a 1920x1080 frame without scaling the clip.
2. **Remotion** puts that clip in the window — title bar, rounded corners, hairline border, shadow —
   on Hokusai's Great Wave, the Kanagawa wallpaper. Nothing moves: the window is placed once and only
   the terminal changes.

Everything visual is a constant at the top of `remotion/src/Demo.tsx`:

| Constant           | What it does                                                |
| ------------------ | ----------------------------------------------------------- |
| `STYLE.background` | the image and the scrim over it                             |
| `STYLE.window`     | radius, border, shadow, opaque fill, title bar and its dots |
| `STYLE.terminal`   | the clip                                                    |
| `STYLE.vignette`   | the inset shadow over the whole frame                       |

The clip's length and size are passed in by `render.sh`, measured with `ffprobe`, so changing the
tape's font or timing needs no edit in `Demo.tsx` and the video is never trimmed or held.

`cd demos/remotion && npx remotion studio` previews it with a timeline; `npm run still -- --frame=240`
renders a single frame.

## Keeping the colours right

The recording is **not** keyed to transparency, and that is deliberate. Keying a terminal to alpha
erodes the anti-aliased edge of every glyph: thin text loses pixels and every edge drags toward the
key colour, so grey text picks up pink edges and stops matching the app. An opaque clip in the app's
own palette avoids all of it.

The background is Hokusai's _Great Wave off Kanagawa_, the wallpaper that ships with Omarchy's
`kanagawa` theme (`/usr/share/omarchy/themes/kanagawa/backgrounds/1-kanagawa.jpg`), public domain, kept
at `remotion/public/bg.jpg`. Any image works: it is `object-fit: cover`.
