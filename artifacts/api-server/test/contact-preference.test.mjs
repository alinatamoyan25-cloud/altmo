import assert from "node:assert/strict";
import test from "node:test";
import { parseContactPreference as parse } from "../src/lib/contact-preference.ts";

const phone = "+7 900 000-00-00";

test("email needs no phone for pickup or courier, and stores none", () => {
  for (const deliveryMethod of ["pickup", "mkad", "outside_mkad"]) {
    assert.deepEqual(parse({ contactMethod: "email", phone, deliveryMethod }), {
      contactMethod: "email", messenger: null, phone: "",
    });
  }
});

test("СДЭК with email needs the carrier phone", () => {
  assert.equal(parse({ contactMethod: "email", deliveryMethod: "russia_cdek" }), null);
  assert.equal(parse({ contactMethod: "email", phone, deliveryMethod: "russia_cdek" }).phone, phone);
});

test("phone needs a valid number and Telegram or MAX", () => {
  const base = { contactMethod: "phone", deliveryMethod: "pickup" };
  assert.equal(parse({ ...base, phone }), null);
  assert.equal(parse({ ...base, phone, messenger: "whatsapp" }), null);
  assert.equal(parse({ ...base, phone: "123", messenger: "max" }), null);
  assert.equal(parse({ ...base, messenger: "max" }), null);
  assert.equal(parse({ ...base, phone, messenger: "max" }).messenger, "max");
});

test("there is no default channel", () => {
  assert.equal(parse({ phone, deliveryMethod: "pickup" }), null);
});
