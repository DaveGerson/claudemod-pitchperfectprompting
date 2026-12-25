#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/products.js <<'JS'
import { readFile } from 'node:fs/promises'

const cache = new Map()
const MAX_AGE = 60_000

export async function getProducts() {
  const hit = cache.get('products')
  if (hit && Date.now() - hit.at < MAX_AGE) return hit.value
  const value = JSON.parse(await readFile('data/products.json', 'utf8'))
  cache.set('products', { value, at: Date.now() })
  return value
}

export function clearProducts() {
  cache.delete('products')
}
JS
cat > src/server.js <<'JS'
import http from 'node:http'
import { getProducts } from './products.js'

http
  .createServer(async (req, res) => {
    if (req.url === '/products') {
      res.setHeader('content-type', 'application/json')
      return res.end(JSON.stringify(await getProducts()))
    }
    res.statusCode = 404
    res.end()
  })
  .listen(3000)
JS
mkdir -p data
node -e 'console.log(JSON.stringify(Array.from({length:20},(_,i)=>({id:i+1,name:"Product "+(i+1),price:5+i})),null,2))' > data/products.json
echo '{ "name": "shop", "type": "module" }' > package.json
