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

# A fresh repository with one unstaged change, so the render is repeatable.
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
