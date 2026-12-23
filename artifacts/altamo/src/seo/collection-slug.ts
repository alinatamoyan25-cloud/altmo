export function collectionSlug(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9а-я]+/gu, '-')
    .replace(/^-|-$/gu, '');
}

export function findCollectionBySlug(slug: string, names: readonly string[]) {
  return names.find(name => name && collectionSlug(name) === slug);
}
