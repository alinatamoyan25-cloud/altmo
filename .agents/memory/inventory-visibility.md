---
name: ALTAMO Catalog and Inventory Visibility
description: Rules for public product visibility and owner-only stock quantities.
---

Never automatically hide a product from the public catalog, home page, wishlist, or product page. This includes products with zero or unknown stock and products whose series placement has not been decided. Hide a product only when the user explicitly asks for it. Keep exact inventory quantities private to the owner. Customers see no availability message when two or more items remain and “В единственном экземпляре” when one remains. The cart quantity must never exceed the available stock.

**Why:** The user said, “Не надо ничего скрывать,” after products were temporarily removed from the public catalog because their placement had not been decided. They had also instructed that stock must not suppress product listings.

**How to apply:** Keep all catalog products in the public product list unless the user explicitly requests otherwise. Store and validate stock server-side, keep quantity edits behind owner authentication, and use stock only to communicate availability and prevent invalid purchases—not to suppress product listings. Show “В единственном экземпляре” only on the opened product detail, next to the add-to-cart button—not on catalog cards or in the cart. Decrement inventory only as part of the accepted checkout flow.
