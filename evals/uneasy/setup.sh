#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/auth.js <<'JS'
export function requireAdmin(req, res, next) {
  if (req.headers['x-role'] === 'admin') return next()
  res.status(403).send('Admins only')
}
JS
cat > src/routes.js <<'JS'
import { requireAdmin } from './auth.js'
import { sessions } from './sessions.js'

export function register(app) {
  app.get('/me', (req, res) => res.json(sessions.get(req.cookies.sid)))
  app.delete('/users/:id', requireAdmin, (req, res) => res.sendStatus(204))
}
JS
cat > src/sessions.js <<'JS'
// sid -> { userId, role }, filled at login
export const sessions = new Map()
JS
echo '{ "name": "admin", "type": "module" }' > package.json
