---
name: ALTAMO Product Photo Fidelity
description: User preference for preserving quality when preparing ALTAMO product photos.
---

For ALTAMO product photos, preserve uploaded originals at full resolution. Show the main image in a 3:4 frame without cropping or zooming; use 4:5 thumbnail frames with visual cropping only. Do not alter or downsample source files unless the user asks.

**Why:** The user explicitly wants the complete original photo in the 3:4 main view and 4:5 crops only in the small thumbnails.

**How to apply:** Keep originals unchanged. Use object-fit: contain in the 3:4 main frame and object-fit: cover in 4:5 thumbnails.
