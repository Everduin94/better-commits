# better-commits: write a conventional commit through the prompts.
#
# Render it from the repository root, not from this folder:
#   ./demos/run.sh better-commits
#
# The tape writes to demos/out/.raw/: run.sh composites that onto the gradient background and writes
# demos/out/better-commits.mp4 + .webm, so the background is not baked into the recording.
Output demos/out/.raw/better-commits.mp4
Require node
Require git

# Settings first: anything after a non-setting command is ignored.
Set Shell bash
Set FontSize 18
Set Columns 130
Set Rows 30
Set Padding 18

# A terminal window: rounded corners, a window bar, and room around it.
# The margin is magenta and not a theme colour, so run.sh can key exactly that out and drop the
# window onto a background of its choosing.
Set Margin 48
Set MarginFill "#ff00ff"
Set BorderRadius 12
Set WindowBar Colorful
Set WindowBarSize 34

Set Theme "Catppuccin Mocha"
Set Framerate 30
Set TypingSpeed 90ms

# A neutral prompt, so the tape reads the same on every machine.
Env PS1 "$ "

# The keystrokes, shared with the tape the Remotion pipeline records. Everything above is a setting,
# and VHS ignores a setting that comes after a non-setting command, so Source stays last.
Source demos/tapes/parts/better-commits.session.tape
