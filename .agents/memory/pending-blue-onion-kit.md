---
name: Pending Blue Onion kit components
description: Exact article, stock, and kit composition provided for a Blue Onion plate not yet in the catalog.
---

The Blue Onion tea trio is article `TT-015` and consists of one tea pair `TP-018` plus one plate `PL-033`. The tea pair is catalog product `121` with available stock 9. `TT-015` is configured to consume one product `121` and one inventory-only component keyed by article `PL-033`, with stock 6; its calculated availability is 6 kits. The plate has no catalog card yet. Do not invent its product measurements or photos before the user adds it.

When the plate is added, assign article `PL-033` and make its catalog product use the existing stock key, or migrate the `PL-033` inventory row and bundle link to the new product ID so kit and standalone sales share one stock count.

**Why:** the user supplied the exact recipe and counts, confirmed the plate is not yet in the catalog, and asked to calculate six kits using an inventory-only component now.

**How to apply:** Keep the article-only stock key attached to `TT-015`; when the catalog card is added, ensure individual plate purchases decrement the same six units.
