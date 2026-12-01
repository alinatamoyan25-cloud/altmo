---
name: Preview routing verification
description: Avoid false recovery claims when Preview and the artifact router use different port mappings.
---

Validate Preview's external port mapping as well as the artifact service before declaring a preview incident resolved.

**Why:** Local and external requests could succeed through the artifact router while the user's mobile Preview still timed out through a different mapping. Restarting processes alone did not resolve the conflicting configuration.

**How to apply:** Compare the root workflow/port mapping with the artifact manifest, retain one workflow per service, and verify the full development URL rather than interpreting the truncated mobile address bar as a complete hostname. A successful local screenshot is not proof of external browser access.
