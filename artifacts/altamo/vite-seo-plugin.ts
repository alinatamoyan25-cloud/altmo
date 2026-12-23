import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, stat, copyFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build, type Plugin } from "vite";
import { publicUrl } from "./src/seo/public-url";

const assetPrefix = "\0altamo-seo-asset:";

function convert(binary: string, source: string, output: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, [
      `${source}[0]`, "-auto-orient", "-resize", "1200x1200>",
      "-background", "white", "-flatten", "-strip", "-quality", "80",
      // Messengers skip heavy preview images.
      "-define", "jpeg:extent=290kb", output,
    ], { stdio: "ignore" });
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`Preview image failed: ${source}`)));
  });
}

async function createPreview(source: string, output: string) {
  try {
    await convert("magick", source, output);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    await convert("convert", source, output);
  }
}

type Rendered = {
  pages: {
    path: string; title: string; description: string; image: string;
    noindex?: boolean; type?: string; body: string; jsonLd?: object;
  }[];
  images: { id: string; source: string }[];
};

const escapeHtml = (value: string) =>
  value.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;").replace(/"/gu, "&quot;");

function buildHtml(template: string, page: Rendered["pages"][number], origin: string) {
  const url = publicUrl(origin, page.path);
  const image = `${origin}${page.image}`;
  const head = [
    `<title>${escapeHtml(page.title)}</title>`,
    `<meta name="description" content="${escapeHtml(page.description)}" />`,
    `<meta name="robots" content="${page.noindex ? "noindex, nofollow" : "index, follow"}" />`,
    `<link rel="canonical" href="${url}" />`,
    ...Object.entries({ title: page.title, description: page.description, image, url, type: page.type ?? "website", site_name: "ALTAMO", locale: "ru_RU" })
      .map(([name, content]) => `<meta property="og:${name}" content="${escapeHtml(content)}" />`),
    `<meta property="og:image:type" content="image/jpeg" />`,
    `<meta property="og:image:alt" content="${escapeHtml(page.title)}" />`,
    ...Object.entries({ card: "summary_large_image", title: page.title, description: page.description, image })
      .map(([name, content]) => `<meta name="twitter:${name}" content="${escapeHtml(content)}" />`),
    page.jsonLd
      ? `<script id="altamo-product-jsonld" type="application/ld+json">${JSON.stringify(page.jsonLd).replace(/</gu, "\\u003c")}</script>`
      : "",
  ].join("\n    ");

  return template
    .replace(/\s*<title>[\s\S]*?<\/title>/u, "")
    .replace(/\s*<meta\s+(?:name="(?:description|robots|twitter:[^"]+)"|property="og:[^"]+")[^>]*>/gu, "")
    .replace("</head>", () => `  ${head}\n  </head>`)
    .replace('<div id="root"></div>', () => `<div id="root">${page.body}</div>`);
}

/** After the production build, writes one HTML file per public page, preview images and a sitemap. */
export function seoPlugin(appDir: string): Plugin {
  let outDir = "";
  let active = false;
  const assetsDir = path.resolve(appDir, "..", "..", "attached_assets");
  const cacheDir = path.resolve(appDir, "..", "..", "generated-artifacts", "seo-preview-cache");

  return {
    name: "altamo-seo",
    configResolved(config) {
      active = config.command === "build" && !config.build.ssr;
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle: {
      order: "post",
      sequential: true,
      async handler() {
        if (!active) return;
        const origin = `https://${process.env.VITE_CANONICAL_HOST || "altamo.store"}`;
        const ssrDir = path.resolve(appDir, "node_modules", ".cache", "altamo-seo");

        await build({
          configFile: false,
          root: appDir,
          logLevel: "warn",
          publicDir: false,
          resolve: {
            alias: [
              {
                find: /^@assets\/(.+)$/,
                replacement: `${assetsDir}/$1`,
                customResolver: (source) => `${assetPrefix}${encodeURIComponent(source)}`,
              },
              { find: "@", replacement: path.resolve(appDir, "src") },
            ],
          },
          plugins: [{
            name: "altamo-seo-assets",
            async load(id) {
              if (!id.startsWith(assetPrefix)) return null;
              const file = decodeURIComponent(id.slice(assetPrefix.length));
              const info = await stat(file);
              const version = `${info.size.toString(36)}-${Math.trunc(info.mtimeMs).toString(36)}`;
              return `export default ${JSON.stringify(`/catalog-photos/${encodeURIComponent(path.basename(file))}?v=${version}`)};`;
            },
          }],
          build: {
            ssr: path.resolve(appDir, "src/seo/prerender.ts"),
            outDir: ssrDir,
            emptyOutDir: true,
            rollupOptions: { output: { entryFileNames: "prerender.mjs" } },
          },
        });

        const entry = pathToFileURL(path.join(ssrDir, "prerender.mjs")).href;
        const { render } = await import(`${entry}?t=${Date.now()}`) as { render: (origin: string) => Rendered };
        const { pages, images } = render(origin);

        const previewDir = path.join(outDir, "og");
        await mkdir(previewDir, { recursive: true });
        await mkdir(cacheDir, { recursive: true });
        await createPreview(path.join(appDir, "public/images/hero2-poster.webp"), path.join(previewDir, "default.jpg"));

        let next = 0;
        await Promise.all(Array.from({ length: 3 }, async () => {
          while (next < images.length) {
            const { id, source } = images[next++];
            const [pathname, version = "0"] = source.split("?v=");
            const file = pathname.startsWith("/catalog-photos/")
              ? path.join(assetsDir, decodeURIComponent(pathname.slice("/catalog-photos/".length)))
              : path.join(appDir, "public", pathname);
            const cached = path.join(cacheDir, `${id}.${version}.v2.jpg`);
            if (!existsSync(cached)) await createPreview(file, cached);
            await copyFile(cached, path.join(previewDir, `${id}.jpg`));
          }
        }));

        const template = await readFile(path.join(outDir, "index.html"), "utf8");
        if (!template.includes('<div id="root"></div>')) throw new Error("SEO: #root not found in index.html");
        for (const page of pages) {
          const directory = path.join(outDir, page.path);
          await mkdir(directory, { recursive: true });
          await writeFile(path.join(directory, "index.html"), buildHtml(template, page, origin));
        }

        const urls = pages.filter((page) => !page.noindex)
          .map((page) => `  <url><loc>${publicUrl(origin, page.path)}</loc></url>`);
        await writeFile(path.join(outDir, "sitemap.xml"),
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`);
        await rm(ssrDir, { recursive: true, force: true });
        console.info(`[altamo-seo] ${pages.length} pages, ${urls.length} in sitemap, ${images.length} preview images.`);
      },
    },
  };
}
