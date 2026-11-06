import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { AppError, newId, text } from './core.ts';
import type { Actor, Database } from './core.ts';
import { allowDocuments } from './documents.ts';
import type { Storage } from './documents.ts';
import { fiscalFile } from './fiscal.ts';
import { loadBrand } from './pdf-brand.ts';
import { mailConfigured, sendMail } from './mail.ts';
import { mobileField } from './catalog.ts';
// oxlint-disable-next-line typescript/no-explicit-any
type Row = Record<string, any>;

/** Documents a customer receives; internal ones (cash, purchases) are not sent from here. */
const customerKinds: Record<string, string> = {
  sale: 'Comprobante de venta', quote: 'Cotización', rental: 'Contrato de alquiler', payment: 'Constancia de pago',
  refund: 'Constancia de reembolso', guarantee: 'Constancia de garantía', 'client-statement': 'Estado de cuenta', 'service-order': 'Orden de servicio',
};
const fiscalNames: Record<string, string> = { '01': 'Factura electrónica', '03': 'Boleta de venta electrónica', '07': 'Nota de crédito electrónica', '08': 'Nota de débito electrónica' };
const senderRoles = ['Administrador', 'Vendedor', 'Contador'];
/** Sends per hour: enough for a busy counter, low enough to stop a runaway or abused account. */
const perActorHour = 40, perCompanyHour = 120;

// ---------------------------------------------------------------------------------------------
// WhatsApp Business (Meta Cloud API). Each company connects its own number; the access token is
// encrypted with a server key and never reaches the browser.

type WhatsAppCall = (path: string, init: { method: string; token: string; body?: BodyInit; json?: unknown }) => Promise<{ ok: boolean; status: number; body: Row | null }>;
const graphVersion = () => (/^v\d{2,3}\.\d$/.test(process.env.WHATSAPP_GRAPH_VERSION ?? '') ? process.env.WHATSAPP_GRAPH_VERSION! : 'v24.0');
const graphCall: WhatsAppCall = async (path, init) => {
  const response = await fetch(`https://graph.facebook.com/${graphVersion()}/${path}`, {
    method: init.method,
    headers: { Authorization: `Bearer ${init.token}`, ...(init.json ? { 'Content-Type': 'application/json' } : {}) },
    body: init.json ? JSON.stringify(init.json) : init.body,
    signal: AbortSignal.timeout(30000),
  });
  const body = (await response.json().catch(() => null)) as Row | null;
  return { ok: response.ok, status: response.status, body };
};
let whatsappOverride: WhatsAppCall | null = null;
/** Tests replace Meta's API with a local fake. */
export function setWhatsAppTransport(call: WhatsAppCall | null) { whatsappOverride = call; }
const whatsapp: WhatsAppCall = (path, init) => (whatsappOverride ?? graphCall)(path, init);
const metaError = (body: Row | null, fallback: string) => {
  const message = body?.error?.error_user_msg || body?.error?.message;
  return typeof message === 'string' && message ? `WhatsApp: ${message.slice(0, 200)}` : fallback;
};

/** AES-256-GCM key for company secrets: VEGA_SECRETS_KEY, or one derived from ApiFact's key. */
function secretsKey() {
  const own = process.env.VEGA_SECRETS_KEY, apifact = process.env.APIFACT_ENCRYPTION_KEY;
  if (own && /^[a-f0-9]{64}$/i.test(own)) return Buffer.from(own, 'hex');
  if (apifact && /^[a-f0-9]{64}$/i.test(apifact)) return Buffer.from(hkdfSync('sha256', Buffer.from(apifact, 'hex'), Buffer.alloc(0), 'vegafact/messaging-secrets/v1', 32));
  throw new AppError('Configura VEGA_SECRETS_KEY (32 bytes en hexadecimal) en el servidor para guardar credenciales de WhatsApp.', 503);
}
async function companyId(db: Database) {
  const row = await db.prepare("SELECT current_setting('vega.company_id', true) AS id").first<Row>();
  if (!row?.id) throw new AppError('Empresa no identificada.', 403);
  return String(row.id);
}
// The company is bound into the ciphertext, so a token copied to another company does not decrypt.
function seal(secret: string, company: string) {
  const nonce = randomBytes(12), cipher = createCipheriv('aes-256-gcm', secretsKey(), nonce);
  cipher.setAAD(Buffer.from(company));
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return `v1:${nonce.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${data.toString('hex')}`;
}
function open(sealed: string, company: string) {
  const [version, nonce, tag, data] = sealed.split(':');
  try {
    if (version !== 'v1') throw new Error('version');
    const decipher = createDecipheriv('aes-256-gcm', secretsKey(), Buffer.from(nonce, 'hex'));
    decipher.setAAD(Buffer.from(company));
    decipher.setAuthTag(Buffer.from(tag, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'hex')), decipher.final()]).toString('utf8');
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('No se pudo leer el token de WhatsApp guardado. Vuelve a conectarlo en Configuración.', 503);
  }
}

/** What the settings screen shows: never the token, only whether one is stored. */
export async function messagingStatus(db: Database, actor: Actor) {
  if (!senderRoles.includes(actor.role)) throw new AppError('Tu rol no permite enviar documentos.', 403);
  const row = await db.prepare('SELECT whatsapp_phone_id,whatsapp_template,whatsapp_language,updated_at FROM messaging_settings').first<Row>();
  return {
    email: mailConfigured(),
    whatsapp: row ? { phoneId: actor.role === 'Administrador' ? row.whatsapp_phone_id : null, template: row.whatsapp_template, language: row.whatsapp_language, updated: row.updated_at } : null,
  };
}

/** Connects (or disconnects) the company's WhatsApp Business number after checking it with Meta. */
export async function setWhatsApp(db: Database, actor: Actor, input: Record<string, unknown>) {
  if (actor.role !== 'Administrador') throw new AppError('Solo un administrador puede conectar WhatsApp.', 403);
  if (input.disconnect === true) {
    await db.prepare('DELETE FROM messaging_settings').run();
    return { connected: false };
  }
  const company = await companyId(db);
  const phoneId = text(input.phoneId, 'Identificador del número', 30);
  if (!/^\d{5,30}$/.test(phoneId)) throw new AppError('El identificador del número (Phone number ID) son solo dígitos; lo encuentras en Meta › WhatsApp › Configuración de la API.');
  const template = text(input.template ?? '', 'Plantilla', 512, true).trim();
  if (template && !/^[a-z0-9_]+$/.test(template)) throw new AppError('El nombre de la plantilla usa minúsculas, números y guion bajo, tal como figura en Meta.');
  const language = text(input.language ?? 'es', 'Idioma', 6, true).trim() || 'es';
  if (!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(language)) throw new AppError('Idioma de la plantilla inválido (por ejemplo es o es_PE).');
  // An empty token keeps the stored one, so the other fields can change without pasting it again.
  const given = typeof input.token === 'string' ? input.token.trim() : '';
  const stored = await db.prepare('SELECT whatsapp_token FROM messaging_settings').first<Row>();
  if (!given && !stored) throw new AppError('Pega el token de acceso permanente de WhatsApp Business.');
  if (given && (given.length < 20 || given.length > 1000 || /\s/.test(given))) throw new AppError('El token de acceso no es válido.');
  const token = given || open(String(stored!.whatsapp_token), company);
  const check = await whatsapp(`${phoneId}?fields=display_phone_number,verified_name`, { method: 'GET', token });
  if (!check.ok || !check.body) throw new AppError(metaError(check.body, `Meta no aceptó el número o el token (${check.status}).`), 422);
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO messaging_settings (whatsapp_phone_id,whatsapp_token,whatsapp_template,whatsapp_language,updated_at,actor_id) VALUES (?,?,?,?,?,?)
    ON CONFLICT (company_id) DO UPDATE SET whatsapp_phone_id=EXCLUDED.whatsapp_phone_id,whatsapp_token=EXCLUDED.whatsapp_token,whatsapp_template=EXCLUDED.whatsapp_template,
    whatsapp_language=EXCLUDED.whatsapp_language,updated_at=EXCLUDED.updated_at,actor_id=EXCLUDED.actor_id`)
    .bind(phoneId, seal(token, company), template, language, now, actor.id).run();
  return { connected: true, number: String(check.body.display_phone_number ?? ''), name: String(check.body.verified_name ?? '') };
}

// ---------------------------------------------------------------------------------------------
// The document to send.

type Outgoing = { bytes: Uint8Array; filename: string; label: string; code: string; customer: string };

async function outgoing(db: Database, storage: Storage, actor: Actor, target: Record<string, unknown>): Promise<Outgoing> {
  const kind = text(target.kind, 'Tipo de documento', 20), id = text(target.id, 'Documento', 100);
  if (kind === 'fiscal') {
    const doc = await db.prepare('SELECT type,series,number,customer_name FROM fiscal_document WHERE id=?').bind(id).first<Row>();
    if (!doc) throw new AppError('Comprobante inexistente.', 404);
    const file = await fiscalFile(db, actor, id, 'pdf', storage);
    return { bytes: file.bytes, filename: file.filename, label: fiscalNames[doc.type] ?? 'Comprobante electrónico', code: `${doc.series}-${String(doc.number).padStart(8, '0')}`, customer: String(doc.customer_name ?? '') };
  }
  if (kind !== 'document') throw new AppError('Tipo de documento inválido.');
  allowDocuments(actor);
  const row = await db.prepare('SELECT storage_key,filename,kind,source_id FROM document WHERE id=?').bind(id).first<Row>();
  if (!row) throw new AppError('Documento no encontrado.', 404);
  allowDocuments(actor, row.kind);
  if (!customerKinds[row.kind]) throw new AppError('Este documento es interno y no se envía al cliente.');
  const object = await storage.get(row.storage_key);
  if (!object) throw new AppError('El archivo no está disponible.', 404);
  const owner = row.kind === 'sale' ? 'SELECT c.name FROM sale s JOIN client c ON c.id=s.client_id WHERE s.id=?'
    : row.kind === 'quote' ? 'SELECT c.name FROM quote q JOIN client c ON c.id=q.client_id WHERE q.id=?'
    : row.kind === 'rental' ? 'SELECT c.name FROM rental r JOIN client c ON c.id=r.client_id WHERE r.contract_id=? LIMIT 1' : null;
  const customer = owner ? await db.prepare(owner).bind(row.source_id).first<Row>() : null;
  return { bytes: new Uint8Array(await object.arrayBuffer()), filename: row.filename, label: customerKinds[row.kind], code: String(row.source_id), customer: String(customer?.name ?? '') };
}

/**
 * Sends a document to the customer by e-mail (attached PDF) or WhatsApp (PDF uploaded to Meta).
 * Only successful sends are logged; a failure answers with the provider's reason.
 */
export async function sendDocument(db: Database, storage: Storage, actor: Actor, input: Record<string, unknown>) {
  if (!senderRoles.includes(actor.role)) throw new AppError('Tu rol no permite enviar documentos.', 403);
  const channel = input.channel === 'email' || input.channel === 'whatsapp' ? input.channel : null;
  if (!channel) throw new AppError('Elige correo o WhatsApp.');
  if (!input.target || typeof input.target !== 'object') throw new AppError('Documento inválido.');
  const target = input.target as Record<string, unknown>;
  const note = text(input.message ?? '', 'Mensaje', 500, true).trim();
  let recipient: string;
  if (channel === 'email') {
    recipient = text(input.to, 'Correo', 254).trim().toLowerCase();
    if (!/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(recipient)) throw new AppError('Correo del destinatario inválido.');
    if (!mailConfigured()) throw new AppError('El envío de correo no está configurado en el servidor (SMTP_URL y MAIL_FROM).', 503);
  } else {
    recipient = mobileField(input.to);
    if (!recipient) throw new AppError('Ingresa el celular del cliente.');
  }
  const since = new Date(Date.now() - 3600_000).toISOString();
  const recent = await db.prepare('SELECT count(*) FILTER (WHERE actor_id=?) AS mine,count(*) AS total FROM document_delivery WHERE created_at>?').bind(actor.id, since).first<Row>();
  if (Number(recent?.mine) >= perActorHour || Number(recent?.total) >= perCompanyHour) throw new AppError('Se alcanzó el límite de envíos por hora. Intenta más tarde.', 429);

  const doc = await outgoing(db, storage, actor, target);
  const brand = await loadBrand(db, null);
  const greeting = doc.customer ? `Estimado(a) ${doc.customer}:` : 'Estimado(a) cliente:';
  if (channel === 'email') {
    const contact = [brand.phone && `Tel. ${brand.phone}`, brand.email, brand.website].filter(Boolean).join(' · ');
    await sendMail({
      to: recipient,
      subject: `${doc.label} ${doc.code} · ${brand.name}`.slice(0, 200),
      text: [greeting, '', `Le enviamos adjunto su ${doc.label.toLowerCase()} ${doc.code}.`, ...(note ? ['', note] : []), '', 'Atentamente,', brand.name, ...(contact ? [contact] : [])].join('\n'),
      fromName: brand.name,
      ...(brand.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(brand.email) ? { replyTo: brand.email } : {}),
      attachments: [{ filename: doc.filename, content: doc.bytes, contentType: 'application/pdf' }],
    }).catch((error: unknown) => {
      if (error instanceof AppError) throw error;
      console.error('mail delivery failed', error instanceof Error ? error.message : String(error));
      throw new AppError('El servidor de correo no aceptó el mensaje. Revisa la dirección e inténtalo de nuevo.', 502);
    });
  } else {
    const settings = await db.prepare('SELECT * FROM messaging_settings').first<Row>();
    if (!settings) throw new AppError('Conecta el número de WhatsApp Business de la empresa en Configuración.', 503);
    const token = open(String(settings.whatsapp_token), await companyId(db));
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', 'application/pdf');
    form.append('file', new Blob([doc.bytes as BlobPart], { type: 'application/pdf' }), doc.filename);
    const media = await whatsapp(`${settings.whatsapp_phone_id}/media`, { method: 'POST', token, body: form });
    if (!media.ok || typeof media.body?.id !== 'string') throw new AppError(metaError(media.body, `WhatsApp no recibió el PDF (${media.status}).`), 502);
    const document = { id: media.body.id, filename: doc.filename };
    const caption = [greeting, `${doc.label} ${doc.code} de ${brand.name}.`, note].filter(Boolean).join('\n').slice(0, 1024);
    // Outside a conversation the customer opened in the last 24 hours, Meta only delivers approved
    // templates: the configured one carries the PDF in its header and {{1}} customer, {{2}} document.
    const message = settings.whatsapp_template
      ? { type: 'template', template: { name: settings.whatsapp_template, language: { code: settings.whatsapp_language }, components: [
          { type: 'header', parameters: [{ type: 'document', document }] },
          { type: 'body', parameters: [{ type: 'text', text: (doc.customer || 'cliente').slice(0, 60) }, { type: 'text', text: `${doc.label} ${doc.code}` }] },
        ] } }
      : { type: 'document', document: { ...document, caption } };
    const sent = await whatsapp(`${settings.whatsapp_phone_id}/messages`, { method: 'POST', token, json: { messaging_product: 'whatsapp', recipient_type: 'individual', to: recipient, ...message } });
    if (!sent.ok) throw new AppError(metaError(sent.body, `WhatsApp no envió el mensaje (${sent.status}).`), 502);
  }
  await db.prepare('INSERT INTO document_delivery (id,channel,target_kind,target_id,recipient,status,created_at,actor_id) VALUES (?,?,?,?,?,?,?,?)')
    .bind(newId('ENV'), channel, String(target.kind), String(target.id).slice(0, 100), recipient, 'sent', new Date().toISOString(), actor.id).run();
  return { sent: true, channel, recipient };
}
