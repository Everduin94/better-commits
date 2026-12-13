# better-commits: write a conventional commit through the prompts.
#
# Render it from the repository root, not from this folder:
#   ./demos/run.sh better-commits
#
# Output is a video plus a gif, both ignored by git.
Output demos/out/better-commits.mp4
Output demos/out/better-commits.gif

Require node
Require git

# Settings first: anything after a non-setting command is ignored.
Set Shell bash
Set FontSize 18
Set Columns 130
Set Rows 26
Set Padding 18
Set Margin 24
Set MarginFill "#1e1e2e"
Set BorderRadius 8
Set Theme "Catppuccin Mocha"
Set Framerate 30
Set TypingSpeed 70ms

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
Sleep 300ms
Ctrl+L
Sleep 300ms
Show

# The demo itself.
Type "bcommits"
Sleep 300ms
Enter
Sleep 1s

# Git status: stage everything that is not staged yet.
Ctrl+a
Sleep 400ms
Enter
Sleep 600ms

# Commit type: the list is filtered as you type.
Type "fix"
Sleep 400ms
Enter
Sleep 500ms

# Scope: app, the default.
Enter
Sleep 500ms

# Ticket.
Type "142"
Sleep 400ms
Enter
Sleep 500ms

# Title.
Type@40ms "guard login against repeated attempts"
Sleep 500ms
Enter
Sleep 500ms

# Body.
Type@40ms "Limit each account to five attempts a minute."
Sleep 500ms
Enter
Sleep 500ms

# Footer: none this time.
Enter
Sleep 600ms

# Preview, then confirm.
Enter
Sleep 2s

Type "git log -1 --stat"
Enter
Sleep 3s
