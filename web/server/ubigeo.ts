// INEI district codes (ubigeo), the edition ApiFact validates against.
// Source: INEI, UBIGEO 2022 (1891 districts), datosabiertos.gob.pe, under ODbL-1.0 (metadata in the file).
import catalog from './catalogs/ubigeos.json' with { type: 'json' };
import { AppError } from './core.ts';

export type Ubigeo = { code: string; department: string; province: string; district: string };

const items = catalog.items as Ubigeo[];
const byCode = new Map(items.map((u) => [u.code, u]));
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const indexed = items.map((u) => ({ u, text: fold(`${u.district} ${u.province} ${u.department} ${u.code}`) }));

export const ubigeoEdition = catalog.metadata.version;

export function findUbigeo(code: string) {
  return byCode.get(code) ?? null;
}

/** Validates an optional ubigeo field: empty, or an existing district code. */
export function ubigeoField(value: unknown, label = 'Ubigeo') {
  const code = typeof value === 'string' ? value.trim() : '';
  if (!code) return '';
  if (!byCode.has(code)) throw new AppError(`${label}: el código ${code} no es un distrito del catálogo INEI.`);
  return code;
}

/** Districts matching every word typed (accents ignored), districts named exactly first. */
export function searchUbigeos(query: string, limit = 20) {
  const words = fold(query).split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length) return [];
  const first = words[0];
  return indexed
    .filter(({ text }) => words.every((w) => text.includes(w)))
    .sort((a, b) => Number(fold(b.u.district) === first) - Number(fold(a.u.district) === first) || a.u.code.localeCompare(b.u.code))
    .slice(0, limit)
    .map(({ u }) => u);
}

/** "MIRAFLORES - LIMA - LIMA" as printed on guides. */
export const ubigeoLabel = (u: Ubigeo | null) => (u ? `${u.district} - ${u.province} - ${u.department}` : '');
