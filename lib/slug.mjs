/** Slug + text-normalisation helpers, diacritic-aware (docs are Vietnamese). */

const COMBINING = /[̀-ͯ]/g;

/** Fold Vietnamese diacritics to ASCII: "giải quyết" -> "giai quyet". */
export function fold(text) {
  return String(text)
    .normalize('NFD')
    .replace(COMBINING, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

/** Lowercased, diacritic-free form used for search matching. */
export function normalizeForSearch(text) {
  return fold(text).toLowerCase();
}

/** Stable heading anchor: "1. Bối cảnh và mục tiêu" -> "1-boi-canh-va-muc-tieu". */
export function slugify(text) {
  const slug = fold(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'section';
}

/** Slug generator that de-duplicates repeated headings within one document. */
export class Slugger {
  constructor() {
    this.seen = new Map();
  }

  slug(text) {
    const base = slugify(text);
    const count = this.seen.get(base) || 0;
    this.seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  }
}
