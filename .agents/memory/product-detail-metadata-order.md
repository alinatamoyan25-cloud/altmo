---
name: ALTAMO Product Detail Metadata Order
description: User's preferred series placement and characteristic order on product detail pages.
---

On ALTAMO product detail pages, show a product's series on the same compact line as its manufacturer, with restrained letter spacing, and keep the series out of the product title. When a collection description is available, use “О коллекции {series}” as its heading and show the description below without repeating the series name. For older products whose collection field is the generic “Винтажная коллекция”, use their named series instead; if the collection field is blank, derive the series from the product title. In the characteristics list, show “Состав набора” immediately after “Коллекция”. Place the purchase controls after the short product description and before the longer collection description.

On mobile product detail pages, keep the manufacturer and series line but make it about 15% smaller, hide the one-line measurement summary, and keep all measurements in “Характеристики”. Do not hide the compact measurements shown in the catalog grid.

**Why:** The user requested this layout from mobile references, wants buyers to reach purchase controls before long collection copy, and clarified the collection heading. They approved a compact mobile test and asked to keep manufacturer/series visible while removing only duplicated one-line measurements.

**How to apply:** When rendering product details, separate a trailing series from the product name for the manufacturer line, resolve a named series for collection-description lookup, render “О коллекции {series}” as the heading and the saved copy verbatim below it, place set composition after collection before other measurements, and keep the purchase button above collection copy. On mobile detail pages, reduce manufacturer-line type size, hide the measurement summary only there, and retain all values in characteristics. Leave catalog-card measurements unchanged. Do not invent copy for collections without a supplied description.
