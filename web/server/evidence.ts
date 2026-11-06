import { createHash } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { AppError, choice, text } from './core.ts';
import type { Actor, Database } from './core.ts';
import type { Storage } from './documents.ts';
type Attachment = { bytes: Uint8Array; type: string };
function attachment(value: unknown, max: number): Attachment | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > Math.ceil(max * 4 / 3) + 100) throw new AppError('La imagen supera el tamaño permitido.');
  const match = /^data:image\/(png|jpeg);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(value);
  if (!match) throw new AppError('Adjunta una imagen PNG o JPEG.');
  const b = Buffer.from(match[2], 'base64');
  if (b.length > max || b.length < 24) throw new AppError('Imagen inválida o demasiado grande.');
  let width = 0, height = 0;
  if (match[1] === 'png') {
    if (b.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || b.subarray(12, 16).toString() !== 'IHDR') throw new AppError('PNG inválido.');
    width = b.readUInt32BE(16); height = b.readUInt32BE(20);
    // The PDF decoder sizes the image from the last IHDR it meets, so a second one could declare
    // dimensions this check never saw: a valid PNG has exactly one, right after the signature.
    for (let offset = 8 + 12 + b.readUInt32BE(8); offset + 8 <= b.length;) {
      const length = b.readUInt32BE(offset), type = b.subarray(offset + 4, offset + 8).toString('latin1');
      if (type === 'IHDR' || length > b.length) throw new AppError('PNG inválido.');
      if (type === 'IEND') break;
      offset += 12 + length;
    }
  } else {
    if (b[0] !== 255 || b[1] !== 216) throw new AppError('JPEG inválido.');
    let offset = 2;
    while (offset + 4 < b.length) {
      if (b[offset] !== 255) break;
      while (b[offset] === 255) offset++;
      const marker = b[offset++]; if (marker === 217 || marker === 218) break;
      if (marker === 1 || marker >= 208 && marker <= 215) continue;
      if (offset + 2 > b.length) break;
      const length = b.readUInt16BE(offset); if (length < 2 || offset + length > b.length) break;
      if ([192, 193, 194].includes(marker) && length >= 8) { height = b.readUInt16BE(offset + 3); width = b.readUInt16BE(offset + 5); break; }
      offset += length;
    }
  }
  if (!width || !height || width > 6000 || height > 6000 || width * height > 12000000) throw new AppError('Usa una imagen de hasta 12 megapíxeles y 6000 píxeles por lado.');
  return { bytes: b, type: 'image/' + match[1] };
}
export async function createEvidence(db: Database, storage: Storage, actor: Actor, input: unknown) {
  if (!['Administrador', 'Almacenero'].includes(actor.role)) throw new AppError('Tu rol no permite registrar evidencia.', 403);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AppError('Solicitud inválida.');
  const p = input as Record<string, unknown>, id = text(p.id, 'Identificador', 80);
  if (!/^[a-zA-Z0-9-]{12,80}$/.test(id)) throw new AppError('Identificador inválido.');
  const delivery = text(p.delivery, 'Entrega', 100), receiver = text(p.receiver, 'Persona que recibió', 150), note = text(p.note ?? '', 'Observaciones', 1000, true);
  const photo = attachment(p.photo, 2 * 1024 * 1024), signature = attachment(p.signature, 1024 * 1024);
  // Drawn signatures are exported by the signature pad as PNG; older clients send no method (attached image).
  const signatureMethod = signature ? choice(p.signatureMethod ?? 'Imagen adjunta', ['Trazada en pantalla', 'Imagen adjunta'], 'Origen de la firma') : '';
  if (signatureMethod === 'Trazada en pantalla' && signature?.type !== 'image/png') throw new AppError('La firma trazada debe enviarse como PNG.');
  const imageHash = (file: Attachment | null) => file ? { type: file.type, hash: createHash('sha256').update(file.bytes).digest('hex') } : null;
  const hash = createHash('sha256').update(JSON.stringify({ delivery, receiver, note, actor: actor.id, photo: imageHash(photo), signature: imageHash(signature), signatureMethod })).digest('hex');
  const previous = await db.prepare('SELECT payload_hash,actor_id FROM delivery_evidence WHERE id=?').bind(id).first<{ payload_hash: string; actor_id: string }>();
  if (previous) { if (previous.payload_hash !== hash || previous.actor_id !== actor.id) throw new AppError('Este identificador pertenece a otra evidencia.', 409); return { id, url: '/api/evidence/' + id }; }
  const row = await db.prepare("SELECT d.id,d.date,d.confirmed_date,d.address,d.bottle_id,d.rental_id,c.name AS client FROM delivery d JOIN client c ON c.id=d.client_id WHERE d.id=? AND d.state IN ('Entregada','Cerrada')").bind(delivery).first<{ date: string; confirmed_date: string | null; address: string; bottle_id: string; rental_id: string; client: string }>();
  if (!row) throw new AppError('Confirma la entrega antes de agregar evidencia.');
  const company = await db.prepare("SELECT name,revision FROM company_settings WHERE id='main'").first<{ name: string; revision: number }>();
  if (!company) throw new AppError('Empresa no configurada.');
  const created = new Date().toISOString(), pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.Helvetica);
  let page = pdf.addPage(), y = 780;
  const clean = (s: string) => s.replace(/[^\x20-\x7e\xa0-\xff]/g, ' ');
  const line = (s: string, size = 11) => {
    const words = clean(s).split(/\s+/); let current = '';
    for (const word of words.flatMap((w) => w.match(/.{1,65}/g) || [])) {
      if (font.widthOfTextAtSize(current + ' ' + word, size) > 495 && current) { draw(current); current = word; } else current += (current ? ' ' : '') + word;
    }
    draw(current); y -= 8;
    function draw(value: string) { if (y < 65) { page = pdf.addPage(); y = 780; } page.drawText(value, { x: 50, y, font, size, color: rgb(0.12, 0.18, 0.27) }); y -= size + 6; }
  };
  line(company.name, 20); line('Constancia interna de entrega', 16); line('Registro: ' + id); line('Entrega: ' + delivery); line('Cliente: ' + row.client); line('Dirección: ' + row.address); line('Botella: ' + row.bottle_id + ' · Alquiler: ' + row.rental_id); line('Fecha de entrega: ' + (row.confirmed_date || row.date)); line('Recibió: ' + receiver, 13);
  const drawn = signatureMethod === 'Trazada en pantalla' ? signature : null;
  if (drawn) {
    try {
      const image = await pdf.embedPng(drawn.bytes), size = image.scaleToFit(260, 110);
      if (y - size.height - 40 < 65) { page = pdf.addPage(); y = 780; }
      page.drawImage(image, { x: 50, y: y - size.height, width: size.width, height: size.height });
      y -= size.height + 4;
      page.drawLine({ start: { x: 50, y }, end: { x: 310, y }, thickness: 0.6, color: rgb(0.45, 0.5, 0.58) });
      y -= 14;
      line('Firma trazada en pantalla por ' + receiver + '. Imagen sin certificación digital.', 9);
    } catch { throw new AppError('No se pudo leer la firma trazada. Bórrala y vuelve a firmar.'); }
  } line('Registrado por: ' + actor.name); line('Fecha de registro (UTC): ' + created); line('Observaciones: ' + (note || 'Sin observaciones')); line('Documento interno. No es un comprobante SUNAT ni una firma digital certificada.', 9);
  try {
    for (const [label, file] of [['Fotografía adjunta', photo], ['Firma adjunta', drawn ? null : signature]] as const) {
      if (!file) continue;
      const image = file.type === 'image/png' ? await pdf.embedPng(file.bytes) : await pdf.embedJpg(file.bytes);
      const sheet = pdf.addPage(), dimensions = image.scaleToFit(495, 650);
      sheet.drawText(label, { x: 50, y: 785, font, size: 16 }); sheet.drawText('Entrega: ' + clean(delivery), { x: 50, y: 760, font, size: 10 });
      sheet.drawImage(image, { x: 50, y: 740 - dimensions.height, width: dimensions.width, height: dimensions.height });
    }
  } catch { throw new AppError('No se pudo leer la imagen. Vuelve a guardarla como PNG o JPEG.'); }
  const root = 'evidence/' + id + '/' + crypto.randomUUID(), keys = [root + '.pdf', ...(photo ? [root + '-photo'] : []), ...(signature ? [root + '-signature'] : [])];
  try {
    await storage.put(keys[0], await pdf.save(), { httpMetadata: { contentType: 'application/pdf' } });
    if (photo) await storage.put(root + '-photo', photo.bytes, { httpMetadata: { contentType: photo.type } });
    if (signature) await storage.put(root + '-signature', signature.bytes, { httpMetadata: { contentType: signature.type } });
    await db.batch([
      db.prepare('INSERT INTO command_log (id,actor_id,action,payload_hash,expected_revision,created_at) VALUES (?,?,?,?,?,?)').bind(id, actor.id, 'Evidencia de entrega', hash, company.revision, created),
      db.prepare('INSERT INTO delivery_evidence (id,delivery_id,receiver,note,created_at,actor_id,payload_hash,pdf_key,photo_key,signature_key,photo_type,signature_type,signature_method) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, delivery, receiver, note, created, actor.id, hash, keys[0], photo ? root + '-photo' : null, signature ? root + '-signature' : null, photo?.type || null, signature?.type || null, signatureMethod),
      db.prepare("UPDATE company_settings SET revision=revision+1 WHERE id='main'"),
    ]);
  } catch (e) {
    const saved = await db.prepare('SELECT payload_hash,actor_id,pdf_key FROM delivery_evidence WHERE id=?').bind(id).first<{ payload_hash: string; actor_id: string; pdf_key: string }>();
    if (saved?.pdf_key !== keys[0]) await Promise.allSettled(keys.map((key) => storage.delete(key)));
    if (saved?.payload_hash === hash && saved.actor_id === actor.id) return { id, url: '/api/evidence/' + id };
    if (saved || String(e).includes('stale_revision') || String(e).includes('UNIQUE')) throw new AppError('Los datos cambiaron. Actualiza y reintenta la evidencia.', 409);
    throw e;
  }
  return { id, url: '/api/evidence/' + id };
}
