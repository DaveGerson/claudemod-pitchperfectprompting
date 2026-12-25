#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/settings.html <<'X'
<form action="/settings" method="post">
  <input name="displayName">
  <button type="submit">Submit</button>
</form>
X
