#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
echo "module.exports = { port: Number(process.env.PORT || 3000) }" > src/server-config.js
echo "const fs = require('fs'); module.exports = JSON.parse(fs.readFileSync('config.json', 'utf8')).db" > src/db-config.js
echo "module.exports = require('../config.json').mail" > src/mail-config.js
echo '{ "db": { "host": "localhost" }, "mail": { "from": "team@example.com" } }' > config.json
