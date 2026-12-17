---
name: Vite paths for encoded attachment filenames
description: Vite decodes percent-escaped attachment paths during import resolution.
---

When an attached asset's actual filename literally contains percent-encoded sequences such as `%D0...`, importing it through Vite with that path can resolve to the decoded Unicode filename and fail. Double-encoding the percent signs does not reliably fix Vite's import resolution; place text content under a normal ASCII path inside the app source instead.

**Why:** Vite's import analysis decodes percent escapes while resolving `@assets` paths, but the uploaded file may retain the percent signs in its literal filesystem name.

**How to apply:** For small text attachments that must be bundled by Vite, copy only the needed content into a project-local source file with a simple filename; do not bind application imports to the upload's encoded filename.
