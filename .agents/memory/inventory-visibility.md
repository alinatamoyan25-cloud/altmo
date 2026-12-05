---
name: ALTAMO Inventory Visibility
description: Owner-only stock quantities and customer-facing availability behavior.
---

Keep exact inventory quantities private to the owner. Never hide a product from the catalog, home page, or wishlist solely because its stock is zero or unknown; only hide products when the user explicitly approves it. Customers see no availability message when two or more items remain and “В единственном экземпляре” when one remains. The cart quantity must never exceed the available stock.

**Why:** the user explicitly said not to hide products without her approval after a linked kit disappeared because its component stock was not recorded.

**How to apply:** Store and validate stock server-side, keep quantity edits behind owner authentication, and use stock only to communicate availability and prevent invalid purchases—not to suppress product listings. Show “В единственном экземпляре” only on the opened product detail, next to the add-to-cart button—not on catalog cards or in the cart. Decrement inventory only as part of the accepted checkout flow.
