---
name: Pending Blue Onion kit components
description: Exact article, stock, and kit composition provided for a Blue Onion plate not yet in the catalog.
---

The Blue Onion tea trio is article `TT-015` (catalog product `105`) and consists of one tea pair `TP-018` (catalog product `121`) plus one dessert plate `PL-033`. The tea pair has stock 9; the plate has stock 6. The plate's catalog product ID is also `PL-033`, so its standalone stock row remains the same component row used by `TT-015`. The trio's calculated availability is 6 kits.

Keep the dessert plate's catalog ID and article as `PL-033`. Do not create a separate numeric stock key or duplicate the six pieces.

**Why:** the user specified that standalone dessert plates and the tea trio share the same six physical plates, so selling either must reduce availability in the other.

**How to apply:** Preserve `PL-033` as both the dessert plate's product ID and the kit component ID. When changing either ID, update the inventory row and bundle link together so both sales paths use one stock count.
