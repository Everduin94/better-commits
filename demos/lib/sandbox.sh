#!/usr/bin/env bash
# Builds a throwaway git repository with one unstaged change, so every render of
# a tape starts from exactly the same state. Prints the sandbox path.
#
# Usage: demos/lib/sandbox.sh [sandbox-root]   (default: /tmp/better-commits-vhs)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SANDBOX="${1:-/tmp/better-commits-vhs}"
REPO="$SANDBOX/repo"
BIN="$SANDBOX/bin"

# The tapes run the built CLI, not the sources: this is what users get from npm.
if [ ! -f "$ROOT/dist/index.js" ]; then
  (cd "$ROOT" && npm run build --silent >/dev/null)
fi

rm -rf "$SANDBOX"
mkdir -p "$REPO/src" "$BIN"

# A `bcommits` on PATH, standing in for the globally installed binary.
cat > "$BIN/bcommits" <<SH
#!/usr/bin/env bash
exec node "$ROOT/dist/index.js" "\$@"
SH
chmod +x "$BIN/bcommits"

cd "$REPO"
git init -q -b main
git config user.name "Erik Verduin"
git config user.email "14320878+Everduin94@users.noreply.github.com"
git config commit.gpgsign false

cat > src/login.ts <<'TS'
export function login(username: string, password: string) {
  if (!username || !password) throw new Error("Missing credentials");

  return { username, token: `token-for-${username}` };
}
TS

cat > src/session.ts <<'TS'
import { login } from "./login";

export function signIn(username: string, password: string) {
  const session = login(username, password);
  return { ...session, createdAt: new Date().toISOString() };
}
TS

cat > package.json <<'JSON'
{
  "name": "acme-auth",
  "version": "0.1.0",
  "type": "module"
}
JSON

git add -A
git commit -qm "feat: initial auth module"

# The work the demo commits: a rate limit and the login guard that uses it.
cat > src/rate-limit.ts <<'TS'
const attempts = new Map<string, number[]>();

export function is_rate_limited(key: string, limit = 5, windowMs = 60_000) {
  const now = Date.now();
  const recent = (attempts.get(key) ?? []).filter((at) => now - at < windowMs);

  attempts.set(key, [...recent, now]);
  return recent.length >= limit;
}
TS

cat > src/login.ts <<'TS'
import { is_rate_limited } from "./rate-limit";

export function login(username: string, password: string) {
  if (!username || !password) throw new Error("Missing credentials");
  if (is_rate_limited(username)) throw new Error("Too many attempts");

  return { username, token: `token-for-${username}` };
}
TS

echo "$REPO"
