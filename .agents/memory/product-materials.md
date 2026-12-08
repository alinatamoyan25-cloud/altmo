---
name: ALTAMO Product Materials
description: Rules for representing multiple product materials and finishes as independent values.
---

Represent each material and finish as its own value, except when the product material is explicitly “Хрустальное стекло”: preserve that full phrase in product characteristics, but let the product match both the “Хрусталь” and “Стекло” catalog filters without exposing “Хрустальное стекло” as its own filter choice. All products made of “Хрусталь” should also match “Стекло”. For other mixed materials, keep each material and finish separate.

**Why:** The user asked that crystal glass retain its full material name in product characteristics while customers can find it under either crystal or glass filters, and that all crystal items also appear under glass.

**How to apply:** Store “Хрустальное стекло” as written for the Bohemia glass sets, and map both “Хрустальное стекло” and “Хрусталь” to the customer-facing “Хрусталь” and “Стекло” filter groups. For other mixed materials or finishes, store one label per component and match each separately.

On product detail pages, display all material values together in one “Материал” row, separated by commas; keep the underlying values separate for filtering.

**Why:** The user asked to avoid repeating the “Материал” label for mixed-material products.

**How to apply:** Join material values for display only; do not combine or rewrite their stored values.

## Short labels in the material filter

Only in the checkbox filter: group stainless steel (including 18/8 and other numeric grades) under «Сталь», glazed ceramics under «Керамика», and «Посеребрение 100» together with «Посеребрение». Omit «Акрил» from the available filter choices, without removing its products. Preserve the full original material characteristics in product cards.

**Why:** The user explicitly requested shorter, combined choices in the customer menu while retaining the full characteristics in each product.

**How to apply:** Normalize filter choices and matching together; never rewrite catalogue material data or product-detail labels for this purpose.

Keep “Витрофарфор” as the product's material characteristic, but group it under the existing “Фарфор” customer filter. Do not add a separate material-filter choice for it.

**Why:** The user asked for vitreous porcelain to remain in the ordinary porcelain category rather than creating a new category.

**How to apply:** When adding or filtering products with material “Витрофарфор”, normalize it to “Фарфор” only in filter options and matching; preserve the full material name on the product card.

## Finish filters

Keep “Позолота” and “Посеребрение” out of the customer-facing material filter and offer them under a separate “Покрытие” filter. Group “Посеребрение 100” with “Посеребрение”.

**Why:** The user clarified that gilding and silver plating are finishes, not materials.

**How to apply:** Normalize the filter facets and matching separately; retain the existing full product-characteristic values unless the user asks to change them.

For products whose only recorded material is a plating finish, also match the general “Металл” material filter. If a primary material is recorded with a finish, match the primary material and finish, but not the general “Металл” filter.

**Why:** The user requested automatic classification without manually editing each product, and specified that porcelain, glass, crystal, or another stated base material must remain distinct from a metal-only finish.

**How to apply:** Infer “Металл” only when every recorded material value is a recognized finish. Keep product characteristic wording unchanged; normalize “Посеребрение” variants and “Серебряное покрытие” only in filter logic.
