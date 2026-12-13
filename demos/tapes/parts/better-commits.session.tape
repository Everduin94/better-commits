# The session itself: the sandbox repo, then the keystrokes.
#
# Shared by the tapes that record it, so the flow is written once. Settings stay in the tape, because
# VHS ignores any `Set` that follows a non-setting command like this one.
#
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
