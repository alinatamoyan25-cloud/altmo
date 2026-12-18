---
name: Robokassa tax settings
description: Confirmed ALTAMO tax regime and the unresolved VAT rate required for receipts.
---

ALTAMO's seller is an individual entrepreneur on the simplified tax system, income-only, 6%. Robokassa's `sno` code for this regime is `usn_income`. Do not infer the receipt VAT `tax` value from the 6% income tax regime; leave it unset until the seller's VAT status and applicable rate are confirmed.

**Why:** The user confirmed the tax regime and explicitly asked not to set unconfirmed tax parameters.

**How to apply:** Use `usn_income` for the receipt tax system. Before generating a real receipt or enabling a sandbox receipt payload, obtain the applicable VAT status/rate; do not guess `none`, 5%, 7%, 10%, 20%, or 22%.
