# ALTAMO build performance

Measured on the Replit Linux workspace on 2026-12-18 with Node 24, pnpm 10, and Vite 7.3.5. Commands use `PORT=5000 BASE_PATH=/`.

## Cause

The full root command runs type checks, then builds every workspace. Type checks, the API build, and the mockup sandbox build completed normally. The ALTAMO Vite build was the bottleneck: `products.ts` imports 1,077 photo references (1,069 unique files) totaling 5,736,945,392 bytes (5.34 GiB). Vite treated each imported photo as a bundled asset, reading, hashing, and writing several GiB into `dist/public`.

Before the change, the root build had not finished after five minutes. The ALTAMO process used about 5.5 GiB RSS; total cgroup memory reached 7.08 GiB of the 8 GiB limit. The build was stopped while Vite was still processing photos; it was not an out-of-memory failure.

## Change

Production builds now resolve product-photo imports to stable catalog-photo URLs and stage the original files under `dist/public/catalog-photos`. On the workspace filesystem, staging uses hard links; it falls back to an exact file copy only when the source and output are on different filesystems. Vite development mode continues to resolve the existing `@assets` imports normally.

The production build staged 1,063 used originals totaling 5,600,018,997 bytes (5.22 GiB). The photo files keep their original names and bytes; no photo is re-encoded, resized, reordered, or removed.

## Result

`PORT=5000 BASE_PATH=/ pnpm run build` completed successfully in 39.68 seconds, including the root and workspace type checks. Peak RSS for the build process tree was 1.18 GiB. Workspace build times were 8.98 seconds for the mockup sandbox, about 1.47 seconds for the API server, and 15.04 seconds for ALTAMO's Vite build.

A production-preview smoke test returned the catalog page and an original product photo with identical bytes and SHA-256. The storefront preview was also visually checked. The existing sourcemap and large-JavaScript-chunk warnings remain; they do not fail the build.

## Remaining limit

The build output still contains 5.22 GiB of original product photos as files. Hard links avoid a second local copy, but packaging or uploading the output may still process that full size. No deployment or publication was performed or tested.
