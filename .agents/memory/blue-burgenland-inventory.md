---
name: Blue Burgenland set inventory
description: Physical component rules for two six-piece Blue Burgenland sets.
---

For blue Burgenland, `SET-002` is a set of six plates and consumes six `PL-025` plates; `SET-003` is a set of six bowls and consumes six bowls from the standalone `BV-006` product card. Stock of 12 pieces for each component supports at most two sets. Bundle availability must be derived from component stock, not added as a separate stock row.

**Why:** the user specified the component articles, six pieces per set, and a maximum of two sets because each component has 12 pieces.

**How to apply:** Use the standalone product ID as the inventory component for `BV-006` so single bowls and `SET-003` share one stock count. Keep `PL-025` stock shared with its six-plate set, reserve components when a set is ordered, and derive set availability server-side.