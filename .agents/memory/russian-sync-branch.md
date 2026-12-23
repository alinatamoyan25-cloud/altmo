---
name: Russian Server Sync Branch (prod-ru)
description: Dedicated GitHub branch for automatic synchronization with altamo-api in Yandex Cloud without deploying draft server code from main
---

Russian production server `altamo-api` (`api.altamo.store`) automatically pulls ONLY the `prod-ru` branch from `alinatamoyan25-cloud/altmo` every 5 minutes via a read-only GitHub Deploy Key.

**Why:** The user works exclusively from Replit on an iPhone and wants catalog, price, article, and bundle-link updates to sync automatically to the Russian server without manually running commands in Yandex Cloud, while preventing unfinished/draft server code on `main` from ever auto-deploying to production.

**How to apply:** When the user finishes updating catalog items, prices, articles, or bundle links in Replit (and there is no unfinished draft server code), run `scripts/push-catalog-to-russia.sh` (or push verified release commit to `origin/prod-ru`) after running `pnpm run typecheck` and verifying no secrets/PII are present. Never push draft/untested backend changes to `prod-ru`.

On 2026-12-20, the user confirmed the automatic publication mechanism had been restored and should process `prod-ru` updates every five minutes.

**Why:** Because `attached_assets/` is gitignored, the Russian VM downloads imported `@assets/*` photos from Yandex Object Storage (`altamo-assets-ru-2026`) via `pull-assets-from-yc.mjs` before running Vite build. If a new `@assets/*` import is pushed to `prod-ru` without uploading the file and updating `attached_assets-manifest.json`, `altamo-sync.service` fails the Vite build and automatically rolls back to the previous commit.

**How to apply:** Always publish via `scripts/push-catalog-to-russia.sh` (which runs `node scripts/sync-assets-to-yc.mjs` before pushing `origin/prod-ru`), then verify the live `altamo.store` bundle reflects the new commit. Preserve existing secret-isolation boundaries.

For a fresh Yandex bootstrap, never overwrite existing catalog, price, or stock rows. Apply the database schema only when the public database schema is empty; keep warehouse seeding disabled unless the user explicitly authorizes initialization.

**Why:** The user asked to preserve approved prices and inventory while setting up the Russian server, without publishing or importing unintended data.

**How to apply:** Back up any existing database before setup, skip automatic schema changes on non-empty databases, and leave `ENABLE_PII_COLLECTION=false`.
