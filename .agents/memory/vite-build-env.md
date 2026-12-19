---
name: ALTAMO build environment
description: How the project supplies required Vite build variables.
---

The root `pnpm build` command supplies defaults for `PORT` and `BASE_PATH` while preserving caller overrides. Direct Vite builds for individual artifacts still require both values.

**Why:** Vite configs need the workflow port and deployment base path, while the root build should work without shell-specific setup.

**How to apply:** Use `pnpm build` for the full workspace; provide `PORT` and `BASE_PATH` when building a Vite artifact directly.
