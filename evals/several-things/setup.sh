#!/usr/bin/env bash
set -euo pipefail
mkdir -p src public
printf 'x' > public/logo.png; printf 'x' > public/logo@2x.png
cat > src/login.html <<'X'
<img src="/logo.png" width="120" alt="Acme">
<form action="/login" method="post">
  <input name="email"><input name="password" type="password">
  <button>Log in</button>
</form>
<a href="/forgot-password">Forgot password?</a>
X
cat > src/messages.js <<'X'
module.exports = {
  badPassword: 'ERROR: AUTHENTICATION FAILURE. INVALID CREDENTIALS.',
  noAccount: 'ERROR: ACCOUNT RECORD NOT FOUND.',
  lockedOut: 'Your account has been locked after 5 failed attempts. Contact support to restore access.',
}
X
