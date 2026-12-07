export const PRODUCT_COLOR_FILTER_ORDER = [
  "Белый",
  "Молочный",
  "Прозрачный",
  "Серебристый",
  "Коричневый",
  "Чёрный",
  "Золотой",
  "Бронзовый",
  "Голубой",
  "Синий",
  "Зелёный",
  "Жёлтый",
  "Оранжевый",
  "Красный",
  "Розовый",
  "Многоцветный",
] as const;

export type ProductFilterColor = (typeof PRODUCT_COLOR_FILTER_ORDER)[number];

export function sortProductFilterColors(colors: string[]) {
  return [...colors].sort((first, second) => {
    const firstIndex = PRODUCT_COLOR_FILTER_ORDER.indexOf(first as ProductFilterColor);
    const secondIndex = PRODUCT_COLOR_FILTER_ORDER.indexOf(second as ProductFilterColor);
    const firstRank = firstIndex < 0 ? PRODUCT_COLOR_FILTER_ORDER.length : firstIndex;
    const secondRank = secondIndex < 0 ? PRODUCT_COLOR_FILTER_ORDER.length : secondIndex;

    if (firstRank !== secondRank) return firstRank - secondRank;
    return first.localeCompare(second, "ru-RU", { sensitivity: "base" });
  });
}
