---
name: ALTAMO Catalog Card Metadata Style
description: User's preferred treatment for manufacturer and measurement lines on catalog cards.
---

On ALTAMO catalog cards, keep manufacturer/series and measurement labels at 10px with 0.08em letter spacing and 70% opacity. Render manufacturer/series in uppercase, but preserve lowercase measurement units such as “мл” and “см”. Keep the measurement line close to the product name.

**Why:** The user asked for the card metadata to match their reference screenshot and confirmed the original 10px sizing.

**How to apply:** Preserve this styling when changing product-card typography; do not uppercase measurement values or shrink these labels to 9px.

## Country fallback for catalog cards

On catalog product cards, show manufacturer and series/collection as before when a manufacturer is present, without adding the country. If the manufacturer is absent, show the country of origin translated into English followed by the series/collection when present. If country is absent but series/collection exists, show that value alone; hide the line only when all values are absent. Keep the product-detail country characteristic in Russian. Apply this rule only to catalog cards, not homepage or wishlist cards.

**Why:** the user clarified that English country names replace a missing manufacturer on catalog cards and should sit before any available series/collection, while the Russian product-detail country stays unchanged.

**How to apply:** Translate known country names at the catalog display layer without changing stored country values or product-detail rendering. Preserve the line's existing font, size, color, position, and separator.
