import type { Product } from "@/data/products";
import { getProductSeries } from "@/data/products";
import { collectionDescriptions } from "@/data/collections";

export type ProductCopyFields = {
  shortDescription: string;
  itemDescription: string;
  collectionDescription: string;
};

export function getDefaultProductCopy(product: Product): ProductCopyFields {
  const isInteriorCollectible = product.category === "Декор" || product.subcategory === "Вазы";
  const productSeries = getProductSeries(product);
  const collectionName = product.collection && product.collection !== "Винтажная коллекция"
    ? product.collection
    : productSeries;

  return {
    shortDescription: product.shortDescription ?? (isInteriorCollectible ? "" : product.description),
    itemDescription: product.itemDescription ?? (isInteriorCollectible ? product.description : ""),
    collectionDescription:
      product.collectionDescription?.trim() || collectionDescriptions[collectionName] || "",
  };
}

export function resolveProductCopy(
  product: Product,
  savedCopy?: Partial<ProductCopyFields> | null,
): ProductCopyFields {
  const defaults = getDefaultProductCopy(product);
  return {
    shortDescription: savedCopy?.shortDescription ?? defaults.shortDescription,
    itemDescription: savedCopy?.itemDescription ?? defaults.itemDescription,
    collectionDescription: savedCopy?.collectionDescription ?? defaults.collectionDescription,
  };
}

export function splitDescriptionParagraphs(description: string): string[] {
  return description.split(/\n\s*\n/u).map((paragraph) => paragraph.trim()).filter(Boolean);
}
