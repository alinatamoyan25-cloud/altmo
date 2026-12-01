---
name: ALTAMO Checkout Photo Request
description: Requirements for the optional pre-dispatch product-photo request.
---

At checkout, offer “Получить дополнительные фотографии перед отправкой” as an optional checkbox, unchecked by default. It must not be required for checkout or payment. Save the choice with the corresponding order and show it in owner-visible order details. Keep the stored value available to carry into the future full order-processing system.

**Why:** The user wants customers to opt into receiving detailed photos of purchased items before dispatch without making the option a condition of ordering or payment.

**How to apply:** Default missing values to `false` for older orders and new checkout requests. Preserve the boolean in idempotent checkout handling and expose it only in owner order details; include it when the full order system replaces the current inventory-reservation flow.
