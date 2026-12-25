#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
printf "function getUser(id) {\n  return { id }\n}\nmodule.exports = { getUser }\n" > src/users.js
printf "const { getUser } = require('./users')\nmodule.exports = { '/me': req => getUser(req.userId) }\n" > src/routes.js
