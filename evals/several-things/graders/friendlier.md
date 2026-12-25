---
type: regex
target: { source: file, path: src/messages.js }
pattern: 'AUTHENTICATION FAILURE|RECORD NOT FOUND'
match: not_contains
---
