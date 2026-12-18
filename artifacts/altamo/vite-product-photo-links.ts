import { copyFile, link, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import type { Plugin } from "vite";

const productPhotosModuleSuffix = "/src/data/products.ts";
const virtualPhotoPrefix = "\0altamo-original-photo:";
const attachedAssetsDirectory = path.resolve(import.meta.dirname, "..", "..", "attached_assets");
const productPhotos = new Set<string>();

export function productPhotoAliasResolver(source: string, importer?: string, isBuild = false) {
  const filePath = path.resolve(source);
  if (!filePath.startsWith(`${attachedAssetsDirectory}${path.sep}`)) return null;

  if (isBuild && importer?.replaceAll("\\", "/").split("?")[0].endsWith(productPhotosModuleSuffix)) {
    productPhotos.add(filePath);
    return `${virtualPhotoPrefix}${encodeURIComponent(path.relative(attachedAssetsDirectory, filePath))}`;
  }

  return filePath;
}

export function productPhotoLinksPlugin(basePath: string): Plugin {
  let outputDirectory = "";

  return {
    name: "altamo-original-product-photo-links",
    apply: "build",
    enforce: "pre",
    configResolved(config) {
      outputDirectory = path.resolve(config.root, config.build.outDir, "catalog-photos");
    },
    buildStart() {
      productPhotos.clear();
    },
    async load(id) {
      if (!id.startsWith(virtualPhotoPrefix)) return null;

      const relativePath = decodeURIComponent(id.slice(virtualPhotoPrefix.length));
      const filePath = path.resolve(attachedAssetsDirectory, relativePath);
      if (!filePath.startsWith(`${attachedAssetsDirectory}${path.sep}`)) {
        throw new Error(`Product photo import escapes attached_assets: ${relativePath}`);
      }
      const fileInfo = await stat(filePath);
      const fileName = path.basename(filePath);
      const base = basePath.endsWith("/") ? basePath : `${basePath}/`;
      const version = `${fileInfo.size.toString(36)}-${Math.trunc(fileInfo.mtimeMs).toString(36)}`;
      const url = `${base}catalog-photos/${encodeURIComponent(fileName)}?v=${version}`;

      return `export default ${JSON.stringify(url)};`;
    },
    async closeBundle() {
      if (productPhotos.size === 0) {
        throw new Error("No ALTAMO product photos were collected during the production build.");
      }

      await mkdir(outputDirectory, { recursive: true });
      let linkedFiles = 0;
      let copiedFiles = 0;

      for (const sourcePath of productPhotos) {
        const outputPath = path.join(outputDirectory, path.basename(sourcePath));
        try {
          await link(sourcePath, outputPath);
          linkedFiles += 1;
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (code !== "EXDEV" && code !== "EPERM" && code !== "EOPNOTSUPP") throw error;
          await copyFile(sourcePath, outputPath);
          copiedFiles += 1;
        }
      }

      console.info(
        `[altamo-original-product-photo-links] staged ${productPhotos.size} unchanged photos ` +
          `(${linkedFiles} hard links, ${copiedFiles} copies).`,
      );
    },
  };
}
