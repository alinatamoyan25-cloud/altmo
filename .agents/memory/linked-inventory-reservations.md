---
name: Linked inventory and reservations
description: Business rules for calculated kit stock and restoring canceled order reservations.
---

A configured kit is sellable only when every physical component has a known stock count. Its available quantity is the minimum whole number of kits supported by all component counts and the required quantity per kit, optionally capped by a separate maximum set quantity. A cap never creates stock, and the kit's own inventory row does not add to calculated availability.

Checkout reserves components atomically and reduces their available counts. Cancellation restores the exact component allocations saved with that order, rather than recalculating from the current kit recipe.

**Why:** Missing component counts must not create unlimited kit availability, a user-provided maximum is not the same as a physical count, and a recipe can change after checkout without changing which items that order reserved.

**How to apply:** Keep kit availability and checkout validation server-side. Treat a stated maximum number of sets separately from pieces per set; never infer physical component counts from a bundle cap. Preserve order allocation records for the full reservation lifecycle.

On the Rosenthal “Розенталь разное” sheet, `ROZ-002` is one complete set containing one each of `ROZ-015`, `ROZ-010`, `ROZ-011`, `ROZ-012`, `ROZ-013`, and `ROZ-014`. The sheet's `ROZ-12` is a typo for the existing article `ROZ-012`. The bundle-to-component links are configured in `product_bundle_components`.

**Why:** The user specified that standalone rosettes and the six-piece set share the same physical items, so selling either form must reduce availability in the other.

**How to apply:** Keep all six component links at one piece each. Checkout must reserve the individual component rows for a set order, and standalone sales must reduce the calculated set availability. Do not change prices or product characteristics while maintaining this relationship.

For red Burgenland, `PL-064` is a set of six `PL-002` plates, capped at three sets. Calculate set availability from the standalone plate stock and do not store a separate set stock count.

**Why:** The user specified the six-piece composition and maximum availability to prevent overselling and double-counting.

**How to apply:** A `PL-064` order must reserve six `PL-002` plates per set. A standalone `PL-002` sale must immediately reduce the number of available `PL-064` sets.

`TP-SET003` is an independent boxed set; its stock does not share or derive from standalone `TP-003` coffee pairs.

**Why:** The user explicitly clarified that `TP-SET003` is independent.

**How to apply:** Keep `TP-SET003` as its own inventory count and do not create a bundle link to `TP-003`.

В отчётах по таблицам также указывать найденные связи между артикулами: артикул комплекта, артикулы компонентов и количество каждого компонента. Если связей не найдено или они не менялись, явно сообщать об этом.

**Why:** Пользователь попросила включать информацию о связках в отчёты, чтобы состав комплектов и учёт общих остатков были видны при проверке.

**How to apply:** После обработки листа перечислять подтверждённые связи и изменения. Не выводить связи из названия или неоднозначных примечаний без подтверждения.
