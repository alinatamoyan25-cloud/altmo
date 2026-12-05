---
name: Preview routing verification
description: Verify Preview routing and avoid sharing temporary development URLs as stable links.
---

Validate Preview's external port mapping as well as the artifact service before declaring a preview incident resolved.

**Why:** Local and external requests could succeed while the user's embedded Preview still timed out. A listening process does not establish that the managed workflow is healthy: an older process can serve requests while the registered workflow fails on an occupied port. Restarting alone did not eliminate the duplicate launch configuration.

**How to apply:** Compare the root workflow/port mapping with the artifact manifest, retain one managed launch path per service, and check its running state and owned port as well as HTTP responses. Verify the full development URL rather than interpreting the mobile address bar as the canonical hostname. If the editor's Open button targets a different host, test that exact host. When the app, port, and current development URL work but the button's host returns a Replit 404 even after one restart, treat it as a Replit routing issue; do not change app code to compensate.

Do not send `REPLIT_DEV_DOMAIN` links as stable, shareable product links. Use the app's Preview for in-workspace inspection; for a link intended to open reliably outside the workspace, use the published URL obtained through the deployment workflow.

**Why:** Replit development URLs are temporary and private by default; sharing the URL alone does not grant access. The user reported that direct links to product pages repeatedly failed to open.

**How to apply:** Never present a development-domain link as a permanent fix. If the app is not published, show the page in Preview and explain that a stable public link requires publication.
