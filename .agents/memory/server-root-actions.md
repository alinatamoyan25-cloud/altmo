---
name: Root actions on the ALTAMO Russian server
description: Auto-deploy is unprivileged; anything needing root is run by the owner from a checksum-verified root-owned copy.
---

`prod-ru` auto-deploy cannot change systemd, nginx, backups or secrets, by design. Hand the owner one command that copies the script to `/root`, checks its SHA-256, then runs it. Never make root (cron, timers, sudo) execute files inside `/opt/altamo`.

**Why:** that folder is writable by the auto-deploy user, so running from it would let pushed code become root and reach live payment secrets.

**How to apply:** recompute the hash after every edit of such a script. The owner works from an iPhone and wants one paste, not terminal work.
