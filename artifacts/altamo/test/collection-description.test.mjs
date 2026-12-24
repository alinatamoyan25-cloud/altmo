import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { createServer } from "vite";

const appRoot = path.resolve(".");
process.env.PORT ??= "5000";
process.env.BASE_PATH ??= "/";

const vite = await createServer({
  configFile: path.join(appRoot, "vite.config.ts"),
  root: appRoot,
  server: { middlewareMode: true },
  appType: "custom",
});

const { catalogProducts, getProductSeries } = await vite.ssrLoadModule("/src/data/products.ts");
const {
  getCatalogCollectionDescription,
  getDefaultProductCopy,
  splitDescriptionParagraphs,
} = await vite.ssrLoadModule("/src/data/product-copy.ts");

test.after(async () => {
  await vite.close();
});

function productsForSeries(series) {
  return catalogProducts.filter(product => getProductSeries(product) === series);
}

test("Rosenthal Maria white uses the same intact copy as its product details", () => {
  const whiteMaria = catalogProducts.filter(product =>
    product.brand === "Rosenthal"
    && getProductSeries(product) === "Maria"
    && product.color.length === 1
    && product.color[0] === "Белый",
  );
  assert.ok(whiteMaria.length > 0);

  const productDescription = getDefaultProductCopy(whiteMaria[0]).collectionDescription;
  assert.ok(productDescription.includes("Rosenthal Maria White"));
  assert.equal(getCatalogCollectionDescription("Maria", whiteMaria), productDescription);
  assert.equal(splitDescriptionParagraphs(productDescription).length, 2);
});

test("Pompadour and Sanssouci descriptions stay identical to product details", () => {
  for (const series of ["Pompadour", "Sanssouci"]) {
    const products = productsForSeries(series);
    const expected = getDefaultProductCopy(products[0]).collectionDescription;
    assert.ok(expected);
    assert.ok(products.every(product =>
      getDefaultProductCopy(product).collectionDescription === expected,
    ));
    assert.equal(getCatalogCollectionDescription(series, products), expected);
  }
});

test("every series displays copy only when its filtered products resolve unambiguously", () => {
  const bySeries = new Map();
  for (const product of catalogProducts) {
    const series = getProductSeries(product);
    if (!series) continue;
    const products = bySeries.get(series) ?? [];
    products.push(product);
    bySeries.set(series, products);
  }

  for (const [series, products] of bySeries) {
    const descriptions = new Set(
      products.map(product => getDefaultProductCopy(product).collectionDescription.trim()),
    );
    const expected = descriptions.size === 1 && !descriptions.has("")
      ? [...descriptions][0]
      : "";
    assert.equal(getCatalogCollectionDescription(series, products), expected, series);
  }
});

test("ambiguous variants, multiple series, and missing copy render no collection text", () => {
  assert.equal(getCatalogCollectionDescription("Maria", productsForSeries("Maria")), "");
  assert.equal(getCatalogCollectionDescription(null, productsForSeries("Maria")), "");
  assert.equal(getCatalogCollectionDescription("Maria", []), "");

  const pompadour = productsForSeries("Pompadour");
  const anotherManufacturer = { ...pompadour[0], brand: "Other manufacturer" };
  assert.equal(
    getCatalogCollectionDescription("Pompadour", [...pompadour, anotherManufacturer]),
    "",
  );
});
