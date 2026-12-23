/** The static server serves each page from a folder, so the final address ends with a slash. */
export function publicUrl(origin: string, path: string) {
  return `${origin}${encodeURI(path.replace(/\/?$/u, '/'))}`;
}
