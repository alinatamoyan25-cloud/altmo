const catalogImageWidths = [640, 1200] as const;

export type CatalogImageSources = {
  src: string;
  srcSet?: string;
};

function getProductImagePath(source: string) {
  const pathOnly = source.split(/[?#]/u, 1)[0];
  const builtMarker = "/catalog-photos/";
  const builtIndex = pathOnly.lastIndexOf(builtMarker);

  if (builtIndex >= 0) {
    const encodedName = pathOnly.slice(builtIndex + builtMarker.length);
    const version = source.match(/[?&]v=([^&]+)/u)?.[1];
    if (!version) return null;

    return {
      fileName: decodeURIComponent(encodedName),
      buildPrefix: pathOnly.slice(0, builtIndex),
      development: false,
      version,
    };
  }

  const developmentMarker = "/attached_assets/";
  const developmentIndex = pathOnly.lastIndexOf(developmentMarker);
  if (developmentIndex >= 0 && pathOnly.includes("/@fs/")) {
    return {
      fileName: decodeURIComponent(pathOnly.slice(developmentIndex + developmentMarker.length)),
      buildPrefix: "",
      development: true,
      version: "",
    };
  }

  return null;
}

export function getCatalogImageSources(source: string): CatalogImageSources {
  const productImage = getProductImagePath(source);
  if (!productImage) return { src: source };

  const prefix = productImage.development
    ? (import.meta.env.BASE_URL.endsWith("/") ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`)
    : `${productImage.buildPrefix}/`;
  const urls = catalogImageWidths.map((width) => {
    if (productImage.development) {
      return `${prefix}catalog-thumbnails/${encodeURIComponent(productImage.fileName)}?width=${width}`;
    }

    const versionedName = `${productImage.fileName}.${productImage.version}.${width}.webp`;
    return `${prefix}catalog-thumbnails/${encodeURIComponent(versionedName)}`;
  });

  return {
    src: urls[0],
    srcSet: urls.map((url, index) => `${url} ${catalogImageWidths[index]}w`).join(", "),
  };
}
