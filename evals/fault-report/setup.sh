#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/cart.js <<'X'
function lineTotal(line, discount) {
  return line.price * line.quantity * (1 - discount)
}

function cartTotal(cart) {
  const discount = cart.code ? cart.code.percent / 100 : 0
  const sum = cart.lines.reduce((all, line) => all + lineTotal(line, discount), 0)
  return sum * (1 - discount)
}

module.exports = { lineTotal, cartTotal }
X
