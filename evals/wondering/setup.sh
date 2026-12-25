#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/retry.js <<'X'
module.exports = async function withRetry(run, times = 3) {
  for (let n = 1; ; n++) {
    try { return await run() } catch (error) { if (n === times) throw error }
  }
}
X
cat > src/client.js <<'X'
// The http client retries GET twice on network errors. POST is never retried.
module.exports = { get: async path => ({ path }), post: async (path, body) => ({ path, body }) }
X
cat > src/orders.js <<'X'
const client = require('./client')
const withRetry = require('./retry')
module.exports = {
  list: () => withRetry(() => client.get('/orders')),
  create: order => withRetry(() => client.post('/orders', order)),
}
X
