---
name: ALTAMO Product Photo Fidelity
description: User preference for preserving quality when preparing ALTAMO product photos.
---

For ALTAMO product photos, preserve uploaded originals at full resolution and keep them in exactly the order the user sent them. Published pages must use the original photo files without additional lossy compression or changes to color and detail. Show the entire image in 3:4 catalog cards and the 3:4 main viewer without cropping, color blending, or dimming. Use compact 4:5 thumbnails that crop only their display to fill with no empty edges.

When removing a background, keep the original photo untouched and save a separate transparent PNG. Preserve the source RGB pixels and adjust only the alpha mask; do not regenerate, redraw, or retouch the product.

**Why:** The user requires exact original resolution, color, and detail for buyers, prohibits generated changes to products, and wants the uploaded originals preserved untouched.

**How to apply:** Keep originals unchanged and in upload order. Do not re-encode or downscale product photos for publication; separate storage from the app build if bundle size is a problem. Use object-fit: contain in catalog cards and the 3:4 main frame; use object-fit: cover only in 4:5 gallery thumbnails.
