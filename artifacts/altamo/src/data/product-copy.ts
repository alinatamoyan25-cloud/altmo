import type { Product } from "@/data/products";
import { getProductSeries } from "@/data/products";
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
  variantAnchor?: Product,
): string {
  if (!collectionName) return "";
  if (variantAnchor && getProductSeries(variantAnchor) === collectionName) {
    return getDefaultProductCopy(variantAnchor).collectionDescription;
  }
  return collectionDescriptions[collectionName] || "";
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
