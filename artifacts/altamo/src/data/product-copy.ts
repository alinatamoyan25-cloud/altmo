import type { Product } from "@/data/products";
import { getProductColors, getProductSeries } from "@/data/products";
import { collectionDescriptions } from "@/data/collections";

const rosenthalMariaWhiteCollectionDescription = [
  "Героиня этой съёмки носит жемчуг с мужской белой рубашкой, предпочитает сложные ароматы и обустраивает свой дом с той же взыскательностью, с какой собирает гардероб. Ей близка роскошь, которую узнают по деталям.",
  "В Rosenthal Maria White мы увидели отражение её характера — сочетание женственности, строгости и достоинства. Белоснежный фарфор на её столе столь же выразителен, как нить жемчуга на чёрном шёлке.",
].join("\n\n");

const redBurgenlandCollectionDescription = [
  "Красный Burgenland с его пасторальными сюжетами и почти приторной семейной идиллией невольно напомнил нам мир «Анны Карениной». Мы представили этот безупречный сервиз на семейном столе героев романа.",
  "В своей съёмке нам захотелось столкнуть эту идиллию с безумием человеческих страстей. Приоткрыть двери благополучного дома и показать его таким, каким его знают лишь собственные обитатели.",
  "Ведь фамильные вещи дороги нам не потому, что наша жизнь безупречна, а потому, что они становятся её частью.",
].join("\n\n");

export type ProductCopyFields = {
  shortDescription: string;
  itemDescription: string;
  collectionDescription: string;
};

export function getDefaultProductCopy(product: Product): ProductCopyFields {
  const isInteriorCollectible = product.category === "Декор" || product.subcategory === "Вазы";
  const productSeries = getProductSeries(product);
  const isWhiteRosenthalMaria = product.brand === "Rosenthal"
    && productSeries === "Maria"
    && product.color.length === 1
    && product.color[0] === "Белый";
  const isRedVilleroyBurgenland = product.brand === "Villeroy & Boch"
    && productSeries === "Burgenland"
    && product.color.includes("Красный");
  const collectionName = product.collection && product.collection !== "Винтажная коллекция"
    ? product.collection
    : productSeries;

  return {
    shortDescription: product.shortDescription ?? (isInteriorCollectible ? "" : product.description),
    itemDescription: product.itemDescription ?? (isInteriorCollectible ? product.description : ""),
    collectionDescription:
      product.collectionDescription?.trim()
      || (isRedVilleroyBurgenland
        ? redBurgenlandCollectionDescription
        : isWhiteRosenthalMaria
          ? rosenthalMariaWhiteCollectionDescription
          : collectionDescriptions[collectionName] || ""),
  };
}

export function getCatalogCollectionDescription(
  collectionName: string | null,
  matchingProducts: readonly Product[],
): string {
  if (!collectionName) return "";

  const productsInSeries = matchingProducts.filter(
    product => getProductSeries(product) === collectionName,
  );
  if (productsInSeries.length === 0) return "";

  const manufacturers = new Set(
    productsInSeries.map(product => `${product.brand}\u0000${product.manufacturer ?? ""}`),
  );
  if (manufacturers.size !== 1) return "";

  const descriptionsByVariant = new Map<string, Set<string>>();
  for (const product of productsInSeries) {
    const variantKey = JSON.stringify([
      product.brand,
      product.manufacturer ?? "",
      getProductSeries(product),
      getProductColors(product).sort((first, second) => first.localeCompare(second, "ru-RU")),
    ]);
    const description = getDefaultProductCopy(product).collectionDescription.trim();
    const descriptions = descriptionsByVariant.get(variantKey) ?? new Set<string>();
    descriptions.add(description);
    descriptionsByVariant.set(variantKey, descriptions);
  }

  const uniqueDescriptions = new Set<string>();
  for (const descriptions of descriptionsByVariant.values()) {
    if (descriptions.size !== 1) return "";
    const [description] = descriptions;
    if (!description) return "";
    uniqueDescriptions.add(description);
  }

  return uniqueDescriptions.size === 1 ? [...uniqueDescriptions][0] : "";
}

export function resolveProductCopy(
  product: Product,
  savedCopy?: Partial<ProductCopyFields> | null,
): ProductCopyFields {
  const defaults = getDefaultProductCopy(product);
  return {
    shortDescription: savedCopy?.shortDescription ?? defaults.shortDescription,
    itemDescription: savedCopy?.itemDescription ?? defaults.itemDescription,
    collectionDescription: savedCopy?.collectionDescription?.trim()
      ? savedCopy.collectionDescription
      : defaults.collectionDescription,
  };
}

export function splitDescriptionParagraphs(description: string): string[] {
  return description.split(/\n\s*\n/u).map((paragraph) => paragraph.trim()).filter(Boolean);
}
