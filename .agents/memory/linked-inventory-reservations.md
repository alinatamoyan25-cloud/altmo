---
name: Linked inventory and reservations
description: Business rules for calculated kit stock and restoring canceled order reservations.
---

A configured kit is sellable only when every physical component has a known stock count. Its available quantity is the minimum whole number of kits supported by all component counts and the required quantity per kit, optionally capped by a separate maximum set quantity. A cap never creates stock, and the kit's own inventory row does not add to calculated availability.

Checkout reserves components atomically and reduces their available counts. Cancellation restores the exact component allocations saved with that order, rather than recalculating from the current kit recipe.

**Why:** Missing component counts must not create unlimited kit availability, a user-provided maximum is not the same as a physical count, and a recipe can change after checkout without changing which items that order reserved.

**How to apply:** Keep kit availability and checkout validation server-side. Treat a stated maximum number of sets separately from pieces per set; never infer physical component counts from a bundle cap. Preserve order allocation records for the full reservation lifecycle.

For red Burgenland, `PL-064` is a set of six `PL-002` plates, capped at three sets. Calculate set availability from the standalone plate stock and do not store a separate set stock count.

**Why:** The user specified the six-piece composition and maximum availability to prevent overselling and double-counting.

**How to apply:** A `PL-064` order must reserve six `PL-002` plates per set. A standalone `PL-002` sale must immediately reduce the number of available `PL-064` sets.
