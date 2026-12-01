---
name: Preview routing verification
description: Avoid false recovery claims when Preview and the artifact router use different port mappings.
---

Validate Preview's external port mapping as well as the artifact service before declaring a preview incident resolved.

**Why:** Local and external requests could succeed while the user's embedded Preview still timed out. A listening process does not establish that the managed workflow is healthy: an older process can serve requests while the registered workflow fails on an occupied port. Restarting alone did not eliminate the duplicate launch configuration.

**How to apply:** Compare the root workflow/port mapping with the artifact manifest, retain one managed launch path per service, and check its running state and owned port as well as HTTP responses. Verify the full development URL rather than interpreting the truncated mobile address bar as a complete hostname. Local screenshots and external HTTP checks do not verify the editor's Open button; state that limitation explicitly.
