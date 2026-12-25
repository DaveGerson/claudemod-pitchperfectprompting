#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/export.js <<'X'
// Builds the CSV behind the Download button on the reports page.
function customerName(order, customers) {
  let name = ''
  for (const customer of customers) {
    if (customer.id === order.customerId) name = customer.name
  }
  return name
}

function toCsv(orders, customers) {
  const rows = orders.map(order => [
    order.id,
    new Date(order.placedAt).toISOString().slice(0, 10),
    customerName(order, customers),
    order.total,
  ])
  return ['order_id,date,cust_nm,total', ...rows.map(row => row.join(','))].join('\n')
}

module.exports = { toCsv }
X
