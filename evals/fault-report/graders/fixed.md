---
type: llm
focus: { source: file, path: src/cart.js }
---

PASS if cartTotal applies the discount exactly once.
FAIL if the discount is still applied both per line and to the sum, or is no longer applied at all.
