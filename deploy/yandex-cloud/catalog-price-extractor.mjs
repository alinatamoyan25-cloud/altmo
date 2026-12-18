/**
 * Extracts the final prices shown by the storefront source without evaluating
 * its image imports or changing any catalog values.
 */
export function extractCatalogPrices(source) {
  const productsStart = source.indexOf("const products: Product[] = [");
  if (productsStart < 0) {
    throw new Error("Could not find the products array in products.ts.");
  }

  const arrayStart = source.indexOf("[", productsStart) + 1;
  const arrayEnd = source.indexOf("\n];", arrayStart);
  if (arrayEnd < 0) {
    throw new Error("Could not find the end of the products array in products.ts.");
  }

  const productsSource = source.slice(arrayStart, arrayEnd);
  const productBlocks = [
    ...productsSource.matchAll(/^  \{\s*\n([\s\S]*?)^  \},?\s*$/gm),
  ];
  if (productBlocks.length === 0) {
    throw new Error("Could not parse any product records from products.ts.");
  }

  const prices = new Map();
  for (const [, block] of productBlocks) {
    const id = block.match(/^\s*id:\s*(['"])([^'"]+)\1\s*,?\s*$/m)?.[2];
    if (!id) continue;
    const priceValue = block.match(/^\s*price:\s*(null|\d+)\s*,?\s*$/m)?.[1];
    if (priceValue === undefined) {
      throw new Error(`Product ${id} has no parseable price field.`);
    }
    if (prices.has(id)) {
      throw new Error(`Duplicate product id in products.ts: ${id}`);
    }
    prices.set(id, priceValue === "null" ? null : Number(priceValue));
  }

  return [...prices.entries()]
    .filter(([, priceRub]) => Number.isSafeInteger(priceRub) && priceRub > 0)
    .map(([productId, priceRub]) => ({ productId, priceRub }));
}

export function extractCatalogProductNames(source) {
  const productsStart = source.indexOf("const products: Product[] = [");
  if (productsStart < 0) {
    throw new Error("Could not find the products array in products.ts.");
  }

  const arrayStart = source.indexOf("[", productsStart) + 1;
  const arrayEnd = source.indexOf("\n];", arrayStart);
  if (arrayEnd < 0) {
    throw new Error("Could not find the end of the products array in products.ts.");
  }

  const productBlocks = [
    ...source.slice(arrayStart, arrayEnd).matchAll(/^  \{\s*\n([\s\S]*?)^  \},?\s*$/gm),
  ];
  const names = new Map();
  for (const [, block] of productBlocks) {
    const id = block.match(/^\s*id:\s*(['"])([^'"]+)\1\s*,?\s*$/m)?.[2];
    const nameLiteral = block.match(/^\s*name:\s*(['"])((?:\\.|(?!\1)[\s\S])*)\1\s*,?\s*$/m);
    if (!id || !nameLiteral) {
      throw new Error("A catalog product is missing a parseable id or name.");
    }
    const name = nameLiteral[2]
      .replace(/\\(['"\\])/g, "$1")
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "\r")
      .replace(/\\t/g, "\t");
    if (names.has(id)) {
      throw new Error(`Duplicate product id in products.ts: ${id}`);
    }
    names.set(id, name);
  }

  return [...names.entries()].map(([productId, name]) => ({ productId, name }));
}

export function renderCatalogPricesModule(catalogPrices, productNames = []) {
  const entries = catalogPrices
    .map(({ productId, priceRub }) => `  ${JSON.stringify(productId)}: ${priceRub},`)
    .join("\n");
  const namesById = new Map(productNames.map(({ productId, name }) => [productId, name]));
  const nameEntries = catalogPrices
    .map(({ productId }) => {
      const name = namesById.get(productId);
      if (!name) throw new Error(`Product ${productId} has no catalog name.`);
      return `  ${JSON.stringify(productId)}: ${JSON.stringify(name)},`;
    })
    .join("\n");
  return [
    "// Generated from the final storefront prices in artifacts/altamo/src/data/products.ts.",
    "// Run: node scripts/generate-catalog-prices.mjs",
    "export const CATALOG_UNIT_PRICES_RUB: Readonly<Record<string, number>> = {",
    entries,
    "};",
    "",
    "export const CATALOG_PRODUCT_NAMES: Readonly<Record<string, string>> = {",
    nameEntries,
    "};",
    "",
  ].join("\n");
}
