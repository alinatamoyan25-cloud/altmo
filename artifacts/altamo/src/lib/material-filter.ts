// Customer-facing filter groups only. Product characteristics retain their full labels.
type CoatingFilterLabel = 'Позолота' | 'Посеребрение';

function getCoatingFilterLabel(material: string): CoatingFilterLabel | undefined {
  const value = material.trim().normalize('NFC').replace(/\s+/gu, ' ').toLocaleLowerCase('ru-RU');
  if (value === 'позолота') return 'Позолота';
  if (/^посеребрение(?:\s+\d+)?$/u.test(value) || value === 'серебряное покрытие') {
    return 'Посеребрение';
  }
  return undefined;
}

export function getMaterialFilterOptions(materials: string[]): string[] {
  const values = materials.map(material => material.trim()).filter(Boolean);
  const baseMaterials = values.filter(material => !getCoatingFilterLabel(material));

  if (values.length > 0 && baseMaterials.length === 0) {
    return ['Металл'];
  }

  const hasCoating = baseMaterials.length < values.length;
  const specificBaseMaterials = baseMaterials.filter(material => !/^металл$/i.test(material));
  const filterMaterials = hasCoating && specificBaseMaterials.length > 0
    ? specificBaseMaterials
    : baseMaterials;

  const labels = filterMaterials.flatMap(material => {
    const value = material.trim();
    if (/^акрил$/i.test(value)) return [];
    if (/^(?:хрусталь|хрустальное\s+стекло)$/i.test(value)) return ['Хрусталь', 'Стекло'];
    if (/^(?:нержавеющая\s+)?сталь(?:\s+\d+(?:\/\d+)?)?$/i.test(value)) return ['Сталь'];
    if (/^(?:глазурованная\s+)?керамика$/i.test(value)) return ['Керамика'];
    if (/^(?:плотный\s+)?фаянс$/i.test(value)) return ['Фаянс'];
    if (/^розовое\s+дерево$/i.test(value)) return ['Дерево'];
    if (/^(?:двп|ламинированное\s+покрытие|пробка)$/i.test(value)) return ['Дерево'];
    if (/^витрофарфор$/i.test(value)) return ['Фарфор'];
    return [value];
  });
  return [...new Set(labels)];
}

export function getCoatingFilterOptions(materials: string[]): string[] {
  const coatings = materials
    .map(getCoatingFilterLabel)
    .filter((coating): coating is CoatingFilterLabel => coating !== undefined);
  return [...new Set(coatings)].sort((first, second) =>
    first.localeCompare(second, 'ru-RU', { sensitivity: 'base' }),
  );
}

const materialDisplayOrder = [
  'Фарфор',
  'Витрофарфор',
  'Фаянс',
  'Керамика',
  'Хрусталь',
  'Стекло',
  'Металл',
  'Сталь',
  'Латунь',
  'Бронза',
  'Дерево',
  'Текстиль',
];

export function sortMaterialFilterOptions(materials: string[]): string[] {
  return [...materials].sort((first, second) => {
    const firstIndex = materialDisplayOrder.indexOf(first);
    const secondIndex = materialDisplayOrder.indexOf(second);
    const firstRank = firstIndex < 0 ? materialDisplayOrder.length : firstIndex;
    const secondRank = secondIndex < 0 ? materialDisplayOrder.length : secondIndex;

    if (firstRank !== secondRank) return firstRank - secondRank;
    return first.localeCompare(second, 'ru-RU', { sensitivity: 'base' });
  });
}
