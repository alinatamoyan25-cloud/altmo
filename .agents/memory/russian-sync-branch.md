---
name: Russian Server Sync Branch (prod-ru)
description: Dedicated GitHub branch for automatic synchronization with altamo-api in Yandex Cloud without deploying draft server code from main
---

Russian production server `altamo-api` (`api.altamo.store`) automatically pulls ONLY the `prod-ru` branch from `alinatamoyan25-cloud/altmo` every 5 minutes via a read-only GitHub Deploy Key.

**Why:** The user works exclusively from Replit on an iPhone and wants catalog, price, article, and bundle-link updates to sync automatically to the Russian server without manually running commands in Yandex Cloud, while preventing unfinished/draft server code on `main` from ever auto-deploying to production.

**How to apply:** When the user finishes updating catalog items, prices, articles, or bundle links in Replit (and there is no unfinished draft server code), run `scripts/push-catalog-to-russia.sh` (or push verified release commit to `origin/prod-ru`) after running `pnpm run typecheck` and verifying no secrets/PII are present. Never push draft/untested backend changes to `prod-ru`.

For a fresh Yandex bootstrap, never overwrite existing catalog, price, or stock rows. Apply the database schema only when the public database schema is empty; keep warehouse seeding disabled unless the user explicitly authorizes initialization.

**Why:** The user asked to preserve approved prices and inventory while setting up the Russian server, without publishing or importing unintended data.

**How to apply:** Back up any existing database before setup, skip automatic schema changes on non-empty databases, and leave `ENABLE_PII_COLLECTION=false`.
