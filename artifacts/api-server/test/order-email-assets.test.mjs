import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("server letter logos match the storefront preview logos", () => {
  for (const name of ["logo-light.png", "logo-dark.png"]) {
    assert.ok(readFileSync(new URL(`../email-assets/${name}`, import.meta.url))
      .equals(readFileSync(new URL(`../../altamo/public/email-assets/${name}`, import.meta.url))));
  }
});
