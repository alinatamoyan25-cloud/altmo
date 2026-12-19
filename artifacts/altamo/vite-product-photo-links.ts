import { createReadStream, existsSync } from "node:fs";
import { copyFile, link, mkdir, rename, rm, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

const productPhotosModuleSuffix = "/src/data/products.ts";
const virtualPhotoPrefix = "\0altamo-original-photo:";
const attachedAssetsDirectory = existsSync(path.resolve(import.meta.dirname, "..", "..", "attached_assets"))
  ? path.resolve(import.meta.dirname, "..", "..", "attached_assets")
  : path.resolve(process.cwd(), "..", "..", "attached_assets");
const workspaceDirectory = path.resolve(attachedAssetsDirectory, "..");
const thumbnailCacheDirectory = path.join(workspaceDirectory, "generated-artifacts", "catalog-thumbnail-cache");
const thumbnailWidths = [640, 1200] as const;
const productPhotos = new Map<string, string>();
const pendingThumbnails = new Map<string, Promise<string>>();

function isProductDataImporter(importer?: string) {
  return importer?.replaceAll("\\", "/").split("?")[0].endsWith(productPhotosModuleSuffix) ?? false;
}

function getAssetVersion(fileInfo: { size: number; mtimeMs: number }) {
  return `${fileInfo.size.toString(36)}-${Math.trunc(fileInfo.mtimeMs).toString(36)}`;
}

function getThumbnailCachePath(sourcePath: string, version: string, width: number) {
  return path.join(thumbnailCacheDirectory, `${path.basename(sourcePath)}.${version}.${width}.webp`);
}

async function runImageMagickCommand(binary: string, sourcePath: string, outputPath: string, width: number) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      binary,
      [
        sourcePath,
        "-auto-orient",
        "-resize",
        `${width}x>`,
        "-define",
        "webp:method=6",
        "-define",
        "webp:alpha-quality=100",
        "-quality",
        "94",
        outputPath,
      ],
      { stdio: "ignore" },
    );

    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ImageMagick (${binary}) exited with code ${code} for ${path.basename(sourcePath)}.`));
    });
  });
}

async function runMagick(sourcePath: string, outputPath: string, width: number) {
  try {
    await runImageMagickCommand("magick", sourcePath, outputPath, width);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      await runImageMagickCommand("convert", sourcePath, outputPath, width);
      return;
    }
    throw error;
  }
}

async function ensureThumbnail(sourcePath: string, width: number) {
  if (!(thumbnailWidths as readonly number[]).includes(width)) {
    throw new Error(`Unsupported catalog thumbnail width: ${width}`);
  }

  const sourceInfo = await stat(sourcePath);
  const version = getAssetVersion(sourceInfo);
  const cachePath = getThumbnailCachePath(sourcePath, version, width);
  const pending = pendingThumbnails.get(cachePath);
  if (pending) return pending;

  const task = (async () => {
    try {
      const existing = await stat(cachePath);
      if (existing.size > 0) return cachePath;
    } catch {
      // The cached derivative does not exist yet.
    }

    await mkdir(thumbnailCacheDirectory, { recursive: true });
    const temporaryPath = `${cachePath}.${process.pid}.${Date.now()}.tmp.webp`;
    try {
      await runMagick(sourcePath, temporaryPath, width);
      const outputInfo = await stat(temporaryPath);
      if (outputInfo.size === 0) throw new Error(`ImageMagick created an empty thumbnail for ${path.basename(sourcePath)}.`);
      await rename(temporaryPath, cachePath);
    } catch (error) {
      await rm(temporaryPath, { force: true }).catch(() => undefined);
      throw error;
    }
    return cachePath;
  })();

  pendingThumbnails.set(cachePath, task);
  try {
    return await task;
  } finally {
    pendingThumbnails.delete(cachePath);
  }
}

async function linkOrCopy(sourcePath: string, outputPath: string) {
  await mkdir(path.dirname(outputPath), { recursive: true });
  try {
    await link(sourcePath, outputPath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EEXIST") return;
    if (code !== "EXDEV" && code !== "EPERM" && code !== "EOPNOTSUPP") throw error;
    await copyFile(sourcePath, outputPath);
  }
}

function getImageContentType(filePath: string) {
  switch (path.extname(filePath).toLowerCase()) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    case ".avif":
      return "image/avif";
    default:
      return "application/octet-stream";
  }
}

async function sendImage(
  request: IncomingMessage,
  response: ServerResponse,
  filePath: string,
  cacheControl: string,
) {
  const fileInfo = await stat(filePath);
  const etag = `W/"${fileInfo.size.toString(16)}-${Math.trunc(fileInfo.mtimeMs).toString(16)}"`;
  if (request.headers["if-none-match"] === etag) {
    response.statusCode = 304;
    response.end();
    return;
  }

  response.statusCode = 200;
  response.setHeader("Content-Type", getImageContentType(filePath));
  response.setHeader("Content-Length", String(fileInfo.size));
  response.setHeader("Last-Modified", fileInfo.mtime.toUTCString());
  response.setHeader("ETag", etag);
  response.setHeader("Cache-Control", cacheControl);

  if (request.method === "HEAD") {
    response.end();
    return;
  }

  try {
    await pipeline(createReadStream(filePath), response);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (response.destroyed || request.destroyed || code === "ERR_STREAM_UNABLE_TO_PIPE" || code === "ECONNRESET") {
      return;
    }
    throw error;
  }
}

function getMountedAssetPath(requestUrl: string, basePath: string) {
  const url = new URL(requestUrl, "http://vite.local");
  const normalizedBase = basePath.endsWith("/") ? basePath : `${basePath}/`;
  const relativePath = url.pathname.startsWith(normalizedBase)
    ? url.pathname.slice(normalizedBase.length)
    : url.pathname.replace(/^\/+/u, "");
  return { url, relativePath };
}

function middlewareError(response: ServerResponse, error: unknown) {
  console.error("[altamo-product-photo-links] Failed to serve an image:", error);
  if (!response.headersSent) {
    response.statusCode = 500;
    response.end("Unable to serve the product image.");
  }
}

export function productPhotoAliasResolver(source: string, importer?: string, isBuild = false) {
  const filePath = path.resolve(source);
  if (!filePath.startsWith(`${attachedAssetsDirectory}${path.sep}`)) return null;

  if (isProductDataImporter(importer)) {
    productPhotos.set(path.basename(filePath), filePath);
    if (isBuild) {
      return `${virtualPhotoPrefix}${encodeURIComponent(path.relative(attachedAssetsDirectory, filePath))}`;
    }
  }

  return filePath;
}

export function productPhotoLinksPlugin(basePath: string): Plugin {
  let outputDirectory = "";
  let thumbnailOutputDirectory = "";
  let isProductionBuild = false;
  const normalizedBasePath = basePath.startsWith("/") ? basePath : `/${basePath}`;
  const normalizedBase = normalizedBasePath.endsWith("/") ? normalizedBasePath : `${normalizedBasePath}/`;

  return {
    name: "altamo-original-product-photo-links",
    enforce: "pre",
    configResolved(config) {
      isProductionBuild = config.command === "build";
      outputDirectory = path.resolve(config.root, config.build.outDir, "catalog-photos");
      thumbnailOutputDirectory = path.resolve(config.root, config.build.outDir, "catalog-thumbnails");
    },
    buildStart() {
      if (isProductionBuild) productPhotos.clear();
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
      const version = getAssetVersion(fileInfo);
      const url = `${base}catalog-photos/${encodeURIComponent(fileName)}?v=${version}`;

      return `export default ${JSON.stringify(url)};`;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const requestUrl = request.url;
        if (!requestUrl) return next();

        const { url, relativePath } = getMountedAssetPath(requestUrl, normalizedBasePath);
        const thumbnailPrefix = "catalog-thumbnails/";
        if (relativePath.startsWith(thumbnailPrefix)) {
          let fileName: string;
          try {
            fileName = decodeURIComponent(relativePath.slice(thumbnailPrefix.length));
          } catch {
            response.statusCode = 400;
            response.end("Invalid image path.");
            return;
          }
          const width = Number(url.searchParams.get("width"));
          const sourcePath = productPhotos.get(fileName);
          if (!sourcePath || !(thumbnailWidths as readonly number[]).includes(width)) return next();

          void ensureThumbnail(sourcePath, width)
            .then((thumbnailPath) => sendImage(request, response, thumbnailPath, "public, max-age=300"))
            .catch((error) => middlewareError(response, error));
          return;
        }

        const imageImportPrefix = "/@fs/";
        if (url.pathname.startsWith(imageImportPrefix) && !url.searchParams.has("import")) {
          let sourcePath: string;
          try {
            sourcePath = path.resolve(`/${decodeURIComponent(url.pathname.slice(imageImportPrefix.length))}`);
          } catch {
            return next();
          }
          const fileName = path.basename(sourcePath);
          if (productPhotos.get(fileName) !== sourcePath) return next();

          void sendImage(request, response, sourcePath, "public, max-age=300")
            .catch((error) => middlewareError(response, error));
          return;
        }

        return next();
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const requestUrl = request.url;
        if (!requestUrl) return next();

        const { url, relativePath } = getMountedAssetPath(requestUrl, normalizedBasePath);
        const photosPrefix = "catalog-photos/";
        const thumbnailsPrefix = "catalog-thumbnails/";
        const isThumbnail = relativePath.startsWith(thumbnailsPrefix);
        const prefix = isThumbnail ? thumbnailsPrefix : photosPrefix;
        if (!isThumbnail && !relativePath.startsWith(photosPrefix)) return next();

        let fileName: string;
        try {
          fileName = decodeURIComponent(relativePath.slice(prefix.length));
        } catch {
          response.statusCode = 400;
          response.end("Invalid image path.");
          return;
        }
        const directory = isThumbnail ? thumbnailOutputDirectory : outputDirectory;
        const filePath = path.resolve(directory, fileName);
        if (!filePath.startsWith(`${directory}${path.sep}`)) return next();

        void stat(filePath)
          .then(() => sendImage(
            request,
            response,
            filePath,
            isThumbnail || url.searchParams.has("v")
              ? "public, max-age=31536000, immutable"
              : "public, max-age=300",
          ))
          .catch((error) => {
            if ((error as NodeJS.ErrnoException).code === "ENOENT") return next();
            middlewareError(response, error);
          });
      });
    },
    async closeBundle(error?: Error) {
      if (error || !isProductionBuild) return;
      if (productPhotos.size === 0) {
        throw new Error("No ALTAMO product photos were collected during the production build.");
      }

      await mkdir(outputDirectory, { recursive: true });
      await mkdir(thumbnailOutputDirectory, { recursive: true });
      let linkedOriginals = 0;
      let copiedOriginals = 0;

      for (const sourcePath of productPhotos.values()) {
        const outputPath = path.join(outputDirectory, path.basename(sourcePath));
        try {
          await link(sourcePath, outputPath);
          linkedOriginals += 1;
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (code !== "EXDEV" && code !== "EPERM" && code !== "EOPNOTSUPP") throw error;
          await copyFile(sourcePath, outputPath);
          copiedOriginals += 1;
        }
      }

      const photos = [...productPhotos.values()];
      let nextPhotoIndex = 0;
      const worker = async () => {
        while (nextPhotoIndex < photos.length) {
          const sourcePath = photos[nextPhotoIndex++];
          const sourceInfo = await stat(sourcePath);
          const version = getAssetVersion(sourceInfo);

          for (const width of thumbnailWidths) {
            const thumbnailPath = await ensureThumbnail(sourcePath, width);
            const outputPath = path.join(
              thumbnailOutputDirectory,
              `${path.basename(sourcePath)}.${version}.${width}.webp`,
            );
            await linkOrCopy(thumbnailPath, outputPath);
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, photos.length) }, () => worker()));

      console.info(
        `[altamo-original-product-photo-links] staged ${photos.length} unchanged originals ` +
          `(${linkedOriginals} hard links, ${copiedOriginals} copies) and ` +
          `${photos.length * thumbnailWidths.length} high-quality catalog thumbnails.`,
      );
    },
  };
}
