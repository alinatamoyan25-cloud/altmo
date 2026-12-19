---
name: Robokassa tax settings
description: Confirmed ALTAMO tax regime, no-VAT receipt code, and future configuration overrides.
---

ALTAMO's seller is an individual entrepreneur on the simplified tax system, income-only, 6%, with no VAT. The seller confirmed that business income was absent in 2025 and 2026. Use Robokassa receipt settings `sno=usn_income` and `tax=none`.

**Why:** The user explicitly confirmed these tax parameters for ALTAMO; earlier VAT uncertainty is resolved.

**How to apply:** The integration reads `ROBOKASSA_RECEIPT_SNO` and `ROBOKASSA_RECEIPT_TAX` with these confirmed defaults. A future tax change can be applied through environment settings without rewriting the integration; real payments still require separate approval.
