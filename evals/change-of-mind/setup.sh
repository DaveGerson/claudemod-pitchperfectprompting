#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/onboarding.js <<'X'
// Days after signup on which an onboarding email goes out.
const SEND_DAYS = [1, 4]

const FOOTER = 'Click here to unsubcribe from these emails.'

/** user: { email, signedUpDaysAgo, plan: 'free' | 'pro' } */
function shouldSend(user) {
  return SEND_DAYS.includes(user.signedUpDaysAgo)
}

function body(user) {
  return `Hi ${user.email}, here is a tip for today.\n\n${FOOTER}`
}

module.exports = { SEND_DAYS, shouldSend, body }
X
