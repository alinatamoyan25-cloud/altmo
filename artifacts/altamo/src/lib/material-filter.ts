// Customer-facing filter groups only. Product characteristics retain their full labels.
export function getMaterialFilterOptions(materials: string[]): string[] {
  const labels = materials.flatMap(material => {
    const value = material.trim();
    if (/^акрил$/i.test(value)) return [];
    if (/^(?:нержавеющая\s+)?сталь(?:\s+\d+(?:\/\d+)?)?$/i.test(value)) return ['Сталь'];
    if (/^(?:глазурованная\s+)?керамика$/i.test(value)) return ['Керамика'];
    if (/^посеребрение(?:\s+100)?$/i.test(value)) return ['Посеребрение'];
    return [value];
  });
  return [...new Set(labels)];
}
