import assert from "node:assert/strict";
import { test } from "node:test";
import {
  errorCode,
  orderEmailsSince,
  orderEmailsEnabled,
  processOrderEmailQueue,
  smtpConfigFromEnv,
  smtpTransportOptions,
} from "../src/lib/order-mailer.ts";
import { resolveRobokassaHashAlgorithm } from "../src/lib/robokassa.ts";

const log = { info() {}, error() {} };

function memoryStore(ids) {
  const rows = new Map(ids.map((id) => [id, "prepared"]));
  return {
    rows,
    listReady: async () => [...rows].filter(([, status]) => status === "prepared").map(([id]) => ({ id })),
    claim: async (id) => rows.get(id) === "prepared" && Boolean(rows.set(id, "failed")),
    markSent: async (id) => void rows.set(id, "sent"),
  };
}

test("parallel and repeated runs send each notification once", async () => {
  const store = memoryStore(["a", "b"]);
  const sent = [];
  const run = () => processOrderEmailQueue({ store, verify: async () => {}, send: async (job) => sent.push(job.id), log });
  await Promise.all([run(), run()]);
  await run();
  assert.deepEqual(sent.sort(), ["a", "b"]);
  assert.deepEqual([...store.rows.values()], ["sent", "sent"]);
});

test("an uncertain send is never retried automatically", async () => {
  const store = memoryStore(["a"]);
  let attempts = 0;
  const run = () => processOrderEmailQueue({
    store, verify: async () => {}, log,
    send: async () => { attempts += 1; throw new Error("connection lost"); },
  });
  await run();
  await run();
  assert.equal(attempts, 1);
  assert.equal(store.rows.get("a"), "failed");
});

test("a failed SMTP login leaves the queue untouched", async () => {
  const store = memoryStore(["a"]);
  await assert.rejects(processOrderEmailQueue({
    store, log,
    verify: async () => { throw new Error("auth"); },
    send: async () => assert.fail("must not send"),
  }));
  assert.equal(store.rows.get("a"), "prepared");
});

test("SMTP requires TLS and customer letters are off by default", () => {
  const env = { ALTAMO_SMTP_HOST: "smtp.test", ALTAMO_SMTP_USER: "u@test.invalid", ALTAMO_SMTP_PASSWORD: "x" };
  const options = smtpTransportOptions(smtpConfigFromEnv(env));
  assert.equal(options.secure, true);
  assert.equal(options.requireTLS, true);
  assert.equal(options.tls.rejectUnauthorized, true);
  assert.equal(smtpConfigFromEnv({ ...env, ALTAMO_SMTP_PORT: "25" }), null);
  assert.equal(orderEmailsEnabled(), false);
});

test("Robokassa never silently falls back to MD5", () => {
  assert.equal(resolveRobokassaHashAlgorithm(undefined, true), "SHA256");
  assert.equal(resolveRobokassaHashAlgorithm(undefined, false), "SHA256");
  assert.equal(resolveRobokassaHashAlgorithm("md5", false), null);
  assert.equal(resolveRobokassaHashAlgorithm("md5", true), "MD5");
});

test("customer letters require a cutoff date and internal template errors remain actionable", () => {
  assert.equal(orderEmailsSince({}), null);
  assert.equal(orderEmailsSince({ ALTAMO_ORDER_EMAILS_SINCE: "invalid" }), null);
  assert.equal(orderEmailsSince({ ALTAMO_ORDER_EMAILS_SINCE: "2027-01-01T00:00:00Z" }).toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(errorCode(new Error("ORDER_EMAIL_PRICE_CHANGED")), "ORDER_EMAIL_PRICE_CHANGED");
  assert.equal(errorCode(new Error("recipient buyer@example.test denied")), "UNKNOWN");
});
