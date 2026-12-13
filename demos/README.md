# Demo recordings

Terminal demos are written as [VHS](https://github.com/charmbracelet/vhs) tapes, so a demo is
reproducible instead of a one-off screen recording. Each tape rebuilds a throwaway git repository
before it starts, so replays do not drift.

```
demos/
  run.sh              # render every tape, or the ones you name
  tapes/*.tape        # one file per demo, this is where you edit
  lib/sandbox.sh      # the disposable repo the tapes commit into
  out/                # rendered mp4 + gif, ignored by git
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
demos/out/better-commits.gif
```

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
