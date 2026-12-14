# better-commits: write a conventional commit through the prompts.
#
# Render it with ./demos/render.sh — VHS records this tape, and Remotion puts the recording in a
# terminal window on a background image.
#
# This tape records the terminal and nothing else: no margin, no border radius, no window bar. The
# window chrome, the border and the shadow belong to the Remotion composition, which also means the
# recording stays a plain opaque clip in the palette the app actually uses — keying a terminal to alpha
# thins its text and tints every glyph edge toward the key colour.
Output demos/remotion/public/terminal.mp4
Require node
Require git

# Settings first: VHS ignores any `Set` that follows a non-setting command.
Set Shell bash
Set FontSize 24
Set Columns 108
Set Rows 28
Set Padding 0
Set Margin 0
Set Framerate 30
Set TypingSpeed 90ms

# Kanagawa, from ~/.config/omarchy/themes/kanagawa/colors.toml. Font size and columns are the
# readability pair: 24px is the largest text whose window still leaves a margin in a 1920x1080 frame
# without scaling the clip, and the session's longest line is 95 characters, so 108 columns fits it on
# one line.
Set Theme { "name": "Kanagawa", "black": "#16161d", "red": "#c34043", "green": "#76946a", "yellow": "#c0a36e", "blue": "#7e9cd8", "magenta": "#957fb8", "cyan": "#6a9589", "white": "#c8c093", "brightBlack": "#727169", "brightRed": "#e82424", "brightGreen": "#98bb6c", "brightYellow": "#e6c384", "brightBlue": "#7fb4ca", "brightMagenta": "#938aa9", "brightCyan": "#7aa89f", "brightWhite": "#dcd7ba", "background": "#1f1f28", "foreground": "#dcd7ba", "selection": "#363646", "cursor": "#c8c093" }

# A neutral prompt, so the recording reads the same on every machine.
Env PS1 "$ "

# A fresh repository with one unstaged change, so a replay starts from the same state.
Hide
Type "bash demos/lib/sandbox.sh"
Enter
Sleep 2s
Type "cd /tmp/better-commits-vhs/repo"
Enter
Type "export PATH=/tmp/better-commits-vhs/bin:$PATH"
Enter
Sleep 400ms
Ctrl+L
Sleep 400ms
Show

# The demo itself.
Type "bcommits"
Sleep 800ms
Enter
Sleep 2s

# Git status: stage everything that is not staged yet.
Ctrl+a
Sleep 900ms
Enter
Sleep 1.5s

# Commit type: the list is filtered as you type.
Type "fix"
Sleep 900ms
Enter
Sleep 1.5s

# Scope: app, the default.
Enter
Sleep 1.5s

# Ticket.
Type "142"
Sleep 900ms
Enter
Sleep 1.5s

# Title.
Type@50ms "guard login against repeated attempts"
Sleep 1s
Enter
Sleep 1.5s

# Body.
Type@50ms "Limit each account to five attempts a minute."
Sleep 1s
Enter
Sleep 1.5s

# Footer: none this time.
Enter
Sleep 1.8s

# Preview, then confirm.
Enter
Sleep 3s

Type "git log -1 --stat"
Sleep 600ms
Enter
Sleep 5s
