# better-commits, recorded for the Remotion pipeline: text on a magenta screen and nothing else.
#
# Remotion owns the window — its chrome, its shadow, its transparency — so this tape draws none of
# that: no margin, no border radius, no window bar. The background is pure #ff00ff, and no colour in
# the palette or the UI comes near it, so `demos/render.sh` can key it out without eating any text.
#
# A PNG sequence rather than an mp4: 4:2:0 chroma subsampling smears magenta a pixel or two into
# every glyph edge, which shows up as a pink halo once the clip sits on a light background.
#
# VHS writes a frame sequence to a directory it creates under the working directory and nowhere else,
# so this is `frames/` and render.sh moves it: a nested path silently renders nothing.
Output frames/
Require node
Require git

# Settings first: anything after a non-setting command is ignored.
Set Shell bash
Set FontSize 18
Set Columns 130
Set Rows 30
Set Padding 24
Set Margin 0

Set Theme { "name": "Keyed Magenta", "black": "#45475a", "red": "#f38ba8", "green": "#a6e3a1", "yellow": "#f9e2af", "blue": "#89b4fa", "magenta": "#74c7ec", "cyan": "#94e2d5", "white": "#cdd6f4", "brightBlack": "#6c7086", "brightRed": "#f38ba8", "brightGreen": "#a6e3a1", "brightYellow": "#f9e2af", "brightBlue": "#89b4fa", "brightMagenta": "#74c7ec", "brightCyan": "#94e2d5", "brightWhite": "#cdd6f4", "background": "#ff00ff", "foreground": "#cdd6f4", "selection": "#585b70", "cursor": "#cdd6f4" }
Set Framerate 30
Set TypingSpeed 90ms

# A neutral prompt, so the tape reads the same on every machine. Coloured prompts are drawn with
# palette entries, which are all far from magenta.
Env PS1 "$ "

# The keystrokes, shared with the tape run.sh records. Settings stay above this line.
Source demos/tapes/parts/better-commits.session.tape
