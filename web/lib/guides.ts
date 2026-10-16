// SUNAT catalogs used by dispatch guides (guía de remisión remitente), shared by server and screens.

/** Catalog 20: reasons for a transfer that a goods seller issues guides for (03 only for older drafts). */
export const guideReasons: Record<string, string> = {
  '01': 'Venta',
  '02': 'Compra',
  '03': 'Venta con entrega a terceros',
  '04': 'Traslado entre establecimientos de la misma empresa',
  '05': 'Consignación',
  '06': 'Devolución',
  '13': 'Otros',
  '14': 'Venta sujeta a confirmación del comprador',
  '17': 'Traslado de bienes para transformación',
};

/**
 * Reasons a new guide may use. 03 (sale delivered to a third party) needs the buyer as a third party,
 * which ApiFact does not support yet.
 */
export const issuableReasons = Object.keys(guideReasons).filter((code) => code !== '03');

/** Catalog 18. */
export const guideModalities: Record<string, string> = { '01': 'Transporte público', '02': 'Transporte privado' };

/** Units printed on guides (catalog 03 codes). */
export const guideUnits: Record<string, string> = { NIU: 'unidad', KGM: 'kg', MTQ: 'm³', ZZ: 'servicio' };
