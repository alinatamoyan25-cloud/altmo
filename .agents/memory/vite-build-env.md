---
name: ALTAMO build environment
description: Required environment variables when running the Vite production build locally.
---

Set both `PORT` and `BASE_PATH` when invoking the ALTAMO Vite build directly; the config stops with an error if either is unset.

**Why:** The local build command does not inherit the workflow's required environment automatically.

**How to apply:** Run the build with `PORT=5000 BASE_PATH=/` (or the appropriate configured values).
