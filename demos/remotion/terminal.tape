# better-commits, recorded for the Remotion pipeline.
#
# Remotion owns the frame around the terminal — the window chrome and the shadow — so this tape records
# the terminal itself and nothing else: no margin, no border radius, no window bar.
#
# Readability setting: a 22px font on 108 columns, which is the largest text that still leaves the
# window room to float in a 1920x1080 frame without scaling the clip. The session's longest line is 95
# characters, so 108 still fits it on one line.
#
# The clip is opaque, with the theme's own background. It is deliberately NOT keyed to transparency:
# keying a terminal to alpha erodes the anti-aliased edges of every glyph, which thins the text and
# tints it toward the key colour. The window in Remotion therefore sits behind an opaque terminal,
# and the background image shows around the window, not through it.
Output demos/remotion/public/terminal.mp4
Require node
Require git

# Settings first: anything after a non-setting command is ignored.
Set Shell bash
Set FontSize 22
Set Columns 108
Set Rows 28
Set Padding 0
Set Margin 0
Set Theme "Catppuccin Mocha"
Set Framerate 30
Set TypingSpeed 90ms

# A neutral prompt, so the tape reads the same on every machine.
Env PS1 "$ "

# The keystrokes, shared with the tape run.sh records. Settings stay above this line.
Source demos/tapes/parts/better-commits.session.tape
