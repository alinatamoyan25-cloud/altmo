// Customer-facing filter groups only. Product characteristics retain their full labels.
export function getMaterialFilterOptions(materials: string[]): string[] {
  const labels = materials.flatMap(material => {
    const value = material.trim();
    if (/^акрил$/i.test(value)) return [];
    if (/^(?:хрусталь|хрустальное\s+стекло)$/i.test(value)) return ['Хрусталь', 'Стекло'];
    if (/^(?:нержавеющая\s+)?сталь(?:\s+\d+(?:\/\d+)?)?$/i.test(value)) return ['Сталь'];
    if (/^(?:глазурованная\s+)?керамика$/i.test(value)) return ['Керамика'];
    if (/^(?:плотный\s+)?фаянс$/i.test(value)) return ['Фаянс'];
    if (/^розовое\s+дерево$/i.test(value)) return ['Дерево'];
    if (/^(?:двп|ламинированное\s+покрытие|пробка)$/i.test(value)) return ['Дерево'];
    if (/^витрофарфор$/i.test(value)) return ['Фарфор'];
    if (/^посеребрение(?:\s+100)?$/i.test(value)) return ['Посеребрение'];
    return [value];
  });
  return [...new Set(labels)];
}
