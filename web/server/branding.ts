import { AppError } from './core.ts';
import type { Actor, Database } from './core.ts';
import type { Storage } from './documents.ts';
import { attachment } from './evidence.ts';
import { buildPdf } from './pdf.ts';
import { loadBrand } from './pdf-brand.ts';

const logoLimit = 1024 * 1024;

function allowBranding(actor: Actor) {
  if (actor.role !== 'Administrador') throw new AppError('Solo el administrador cambia el logo de la empresa.', 403);
}

/** Replaces the company logo printed on every document; the previous file is removed afterwards. */
export async function setCompanyLogo(db: Database, storage: Storage, actor: Actor, input: unknown) {
  allowBranding(actor);
  const image = attachment((input as { image?: unknown } | null)?.image, logoLimit, 3000);
  if (!image) throw new AppError('Adjunta el logo en PNG o JPEG.');
  const previous = await db.prepare("SELECT logo_key FROM company_settings WHERE id='main'").first<{ logo_key: string | null }>();
  const key = `branding/logo-${crypto.randomUUID()}.${image.type === 'image/png' ? 'png' : 'jpg'}`;
  await storage.put(key, image.bytes, { httpMetadata: { contentType: image.type } });
  try {
    await db.batch([db.prepare("UPDATE company_settings SET logo_key=?,logo_type=?,revision=revision+1 WHERE id='main'").bind(key, image.type)]);
  } catch (error) {
    await storage.delete(key).catch(() => {});
    throw error;
  }
  if (previous?.logo_key) await storage.delete(previous.logo_key).catch(() => {});
  return { ok: true };
}

export async function removeCompanyLogo(db: Database, storage: Storage, actor: Actor) {
  allowBranding(actor);
  const previous = await db.prepare("SELECT logo_key FROM company_settings WHERE id='main'").first<{ logo_key: string | null }>();
  if (!previous?.logo_key) return { ok: true };
  await db.batch([db.prepare("UPDATE company_settings SET logo_key=NULL,logo_type=NULL,revision=revision+1 WHERE id='main'").bind()]);
  await storage.delete(previous.logo_key).catch(() => {});
  return { ok: true };
}

/** The stored logo, for the preview in the settings page. */
export async function companyLogo(db: Database, storage: Storage) {
  const row = await db.prepare("SELECT logo_key,logo_type FROM company_settings WHERE id='main'").first<{ logo_key: string | null; logo_type: string | null }>();
  if (!row?.logo_key || !row.logo_type) return null;
  const file = await storage.get(row.logo_key);
  return file ? { bytes: new Uint8Array(await file.arrayBuffer()), type: row.logo_type } : null;
}

/** A sample quotation with the current brand, so the company sees its documents before issuing one. */
export async function brandPreview(db: Database, storage: Storage, actor: Actor) {
  if (!['Administrador', 'Vendedor', 'Contador'].includes(actor.role)) throw new AppError('Tu rol no permite ver documentos.', 403);
  const brand = await loadBrand(db, storage);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
  const rows = [
    { description: 'Recarga de oxígeno industrial 10 m³', quantity: 4, price: 85, discount: 0, total: 340 },
    { description: 'Alquiler mensual de cilindro de 10 m³ (incluye mantenimiento y prueba hidrostática vigente)', quantity: 2, price: 45, discount: 10, total: 80 },
    { description: 'Transporte y entrega en planta', quantity: 1, price: 30, discount: 0, total: 30 },
  ];
  const total = rows.reduce((n, r) => n + r.total, 0), subtotal = Math.round((total / 1.18) * 100) / 100;
  return buildPdf({
    kind: 'quote',
    title: 'Cotización',
    id: 'COT-EJEMPLO',
    date: today,
    company: brand,
    client: { name: 'Cliente de ejemplo S.A.C.', doc: '20100070970', address: 'Av. Ejemplo 123, Lima' },
    rows,
    subtotal,
    tax: Math.round((total - subtotal) * 100) / 100,
    total,
    notes: ['Documento de ejemplo: muestra cómo se verán tus documentos impresos.'],
  });
}
