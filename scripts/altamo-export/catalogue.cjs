// Local file inspection only. No network, database access or environment reads.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const ts = require("typescript");

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

function readModule(root, relative) {
  const imports = new Set();
  const source = fs.readFileSync(path.join(root, relative), "utf8").replace(
    /^import\s+(\w+)\s+from\s+['"]@assets\/([^'"]+)['"];?\s*$/gm,
    (_, name, filename) => {
      if (filename.includes("..") || filename.startsWith("/")) throw new Error("Unsafe asset path");
      imports.add(`attached_assets/${filename}`);
      return `const ${name} = ${JSON.stringify(`attached_assets/${filename}`)};`;
    },
  );
  const context = { exports: {} };
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, context, { timeout: 10000 });
  return { exports: context.exports, imports: [...imports].sort() };
}

function catalogue(root) {
  const mod = readModule(root, "artifacts/altamo/src/data/products.ts");
  const descriptions = readModule(root, "artifacts/altamo/src/data/collections.ts").exports.collectionDescriptions;
  const products = mod.exports.default;
  if (!Array.isArray(products) || products.length === 0) throw new Error("Catalogue is empty");
  const ids = products.map(product => product.id);
  if (new Set(ids).size !== ids.length) throw new Error("Duplicate product IDs");
  const publicIds = mod.exports.publicProducts.map(product => product.id);
  const images = [...new Set(products.flatMap(product => product.images))].sort();
  const categories = [...new Set(products.map(product => product.category))];
  const collections = [...new Set(products.map(product => product.collection).filter(Boolean))];
  return {
    format: "altamo-catalogue-export-v1", products, publicIds, images,
    categories, collections, collectionDescriptions: descriptions,
    productCount: products.length, publicCount: publicIds.length, imageCount: images.length,
    sha256: crypto.createHash("sha256").update(canonical({ products, publicIds, categories, collections, descriptions })).digest("hex"),
  };
}

module.exports = { canonical, catalogue };
if (require.main === module) {
  try {
    process.stdout.write(JSON.stringify(catalogue(path.resolve(process.argv[2] || ".")), null, 2) + "\n");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
