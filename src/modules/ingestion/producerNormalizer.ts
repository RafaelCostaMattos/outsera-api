// "A, B and C" | "A, B, and C" | "A and B"
const SEPARATOR = /\s*,\s*(?:and\s+)?|\s+and\s+/i;

export function normalizeProducers(raw: string): string[] {
  const names = raw
    .split(SEPARATOR)
    .map((name) => name.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return [...new Set(names)];
}
