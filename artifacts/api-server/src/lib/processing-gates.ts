export function piiCollectionEnabled(): boolean {
  return process.env.NODE_ENV === "production"
    && process.env.ENABLE_PII_COLLECTION === "true"
    && process.env.ALTAMO_PII_PROCESSING_APPROVED === "true";
}

export function orderProcessingEnabled(): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  return piiCollectionEnabled() && process.env.ALTAMO_ORDER_PROCESSING_APPROVED === "true";
}
