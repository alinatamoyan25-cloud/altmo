---
name: ALTAMO Product Colors
description: Rules for product color values and independent catalog filters.
---

Represent each product color as its own value, not as a combined phrase. Render each value separately in product characteristics and expose a separate filter option for each color. For Winterling's Gold Rim collection, the porcelain color is “Молочный,” with “Золотой” as a separate trim color; do not label the porcelain “Белый.” Treat “Золотой,” “Золотистый,” and “Состаренное золото” as one displayed color, “Золотой”; display “Мультиколор” or “Multicolor” as “Многоцветный.” For Villeroy & Boch Rusticana, use “Красный,” not “Бордовый,” alongside “Молочный.”

Keep displayed product characteristics separate from filter-only colors. A multicolored item may keep “Молочный, многоцветный” in its characteristics while its filter data also includes visually significant colors in the decoration. Use the existing palette only, ignore backgrounds and styling props, and omit colors that are uncertain. When adding products to the source catalog, inspect their photos in the agent workflow and set their filter-only colors without sending photos to an external vision service or editing the displayed color array; owners can adjust the filter list in the admin panel.

**Why:** The user clarified that colors such as “Молочный” and “Зелёный” are separate values, not a combined color name, that turquoise is green, that Gold Rim is milk-colored rather than white, that all gold-tone variants share one color label, and that Rusticana is red rather than burgundy. They also require photo-derived accent colors to affect filtering without changing displayed characteristics, and chose photo review during product entry instead of an external AI service.

**How to apply:** Store display colors as an array of independent labels; don't join color names with “и” into one value. Keep photo-derived colors in separate filter metadata and use them only in catalog filtering, never in product characteristics. Normalize spelling variants such as “Зеленый”/“Зелёный” and “Черный”/“Чёрный” to one displayed filter and characteristic value (“Зелёный” and “Чёрный”). Map “Бирюзовый” to “Зелёный” in product data and filters. Apply the Gold Rim color labels consistently across that collection.
