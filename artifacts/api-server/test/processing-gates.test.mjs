import assert from "node:assert/strict";
import test from "node:test";
import { orderProcessingEnabled, piiCollectionEnabled } from "../src/lib/processing-gates.ts";

test("production personal-data and order processing require separate explicit approvals", () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    pii: process.env.ENABLE_PII_COLLECTION,
    piiApproved: process.env.ALTAMO_PII_PROCESSING_APPROVED,
    orderApproved: process.env.ALTAMO_ORDER_PROCESSING_APPROVED,
  };
  try {
    process.env.NODE_ENV = "production";
    process.env.ENABLE_PII_COLLECTION = "true";
    process.env.ALTAMO_PII_PROCESSING_APPROVED = "false";
    process.env.ALTAMO_ORDER_PROCESSING_APPROVED = "true";
    assert.equal(piiCollectionEnabled(), false);
    assert.equal(orderProcessingEnabled(), false);

    process.env.ALTAMO_PII_PROCESSING_APPROVED = "true";
    assert.equal(piiCollectionEnabled(), true);
    assert.equal(orderProcessingEnabled(), true);
  } finally {
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.nodeEnv;
    if (previous.pii === undefined) delete process.env.ENABLE_PII_COLLECTION;
    else process.env.ENABLE_PII_COLLECTION = previous.pii;
    if (previous.piiApproved === undefined) delete process.env.ALTAMO_PII_PROCESSING_APPROVED;
    else process.env.ALTAMO_PII_PROCESSING_APPROVED = previous.piiApproved;
    if (previous.orderApproved === undefined) delete process.env.ALTAMO_ORDER_PROCESSING_APPROVED;
    else process.env.ALTAMO_ORDER_PROCESSING_APPROVED = previous.orderApproved;
  }
});

test("development permits inventory-flow tests but never enables production PII processing", () => {
  const previous = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "development";
    assert.equal(piiCollectionEnabled(), false);
    assert.equal(orderProcessingEnabled(), true);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});
