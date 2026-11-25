---
name: ALTAMO Inventory Visibility
description: Owner-only stock quantities and customer-facing availability behavior.
---

Keep exact inventory quantities private to the owner. Customers see no availability message when two or more items remain, “В единственном экземпляре” when one remains, and no catalog listing when the quantity reaches zero. The cart quantity must never exceed the available stock.

**Why:** the user explicitly wants to see exact quantities herself while customers see only the limited availability status.

**How to apply:** Store and validate stock server-side, expose only the one-item and sold-out states publicly, and keep quantity edits behind owner authentication. Show “В единственном экземпляре” only on the opened product detail, next to the add-to-cart button—not on catalog cards or in the cart. Decrement inventory only as part of the accepted checkout flow.
