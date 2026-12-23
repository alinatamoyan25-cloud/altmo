const jsonLdPattern = /(<script id="altamo-product-jsonld" type="application\/ld\+json">)([\s\S]*?)(<\/script>)/u;

/** Writes the current availability into the product structured data of a prebuilt page. */
export function withAvailability(html: string, soldOut: boolean) {
  return html.replace(jsonLdPattern, (match, open: string, json: string, close: string) => {
    const data = JSON.parse(json) as { offers?: Record<string, unknown> };
    if (!data.offers) return match;
    data.offers.availability = `https://schema.org/${soldOut ? "OutOfStock" : "InStock"}`;
    return `${open}${JSON.stringify(data).replace(/</gu, "\\u003c")}${close}`;
  });
}
