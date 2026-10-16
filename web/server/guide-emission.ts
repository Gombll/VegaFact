import { AppError, text, today } from './core.ts';
import type { Actor, Database } from './core.ts';
import { issuerRequest } from './apifact.ts';
import { errorMessage, fiscalRoles } from './fiscal.ts';
import { issuableReasons, guideReasons } from '../lib/guides.ts';
// Rows from transport_guide, fiscal tables and company_settings.
// oxlint-disable-next-line typescript/no-explicit-any
type Row = Record<string, any>;

/**
 * Electronic dispatch guides (guía de remisión remitente, 09) through ApiFact. A draft is issued once:
 * ApiFact registers it with the next number of the T series (nothing goes to SUNAT yet); sending and the
 * ticket queries follow. SUNAT offers no test environment for guides, so ApiFact only sends them when its
 * operator enabled it; until then an issued guide waits with its number.
 */

const limit = (value: string | null | undefined, max: number, label: string) => {
  const v = String(value ?? '').trim();
  if (v.length > max) throw new AppError(`${label}: SUNAT admite hasta ${max} caracteres. Anula este borrador y prepara uno más corto.`);
  return v;
};
const lines = (g: Row) => (typeof g.lines === 'string' ? JSON.parse(g.lines) : g.lines) as { code: string; description: string; quantity: number; unit: string }[];
/** What VegaFact keeps of ApiFact's answer: its state, ticket and SUNAT's response, without the request copy. */
const kept = (remote: Row) => { const { data: _data, ...rest } = remote; return rest; };

/** ApiFact's DespatchInput for a draft. Values come from the frozen guide, never from current masters. */
async function despatchBody(db: Database, g: Row, series: string, number: number, issueDate: string) {
  if (!issuableReasons.includes(g.reason)) throw new AppError(`El motivo ${g.reason} (${guideReasons[g.reason] ?? ''}) todavía no se puede emitir. Anula este borrador y prepara uno con otro motivo.`);
  if (g.start_date < issueDate) throw new AppError('La fecha de inicio del traslado ya pasó. Anula este borrador y prepara uno nuevo con la fecha real.');
  const company = await db.prepare("SELECT ruc FROM company_settings WHERE id='main'").first<Row>();
  let transport: Record<string, unknown>;
  if (g.modality === '01') {
    transport = { mode: '01', startDate: g.start_date, carrier: { ruc: g.carrier_ruc, name: limit(g.carrier_name, 200, 'Transportista'), ...(g.carrier_mtc ? { mtcRegistration: g.carrier_mtc } : {}) } };
  } else {
    // Drafts prepared before names and surnames were registered apart take them from the driver's record.
    const names = g.driver_first_name && g.driver_family_name ? { first_name: g.driver_first_name, family_name: g.driver_family_name }
      : await db.prepare("SELECT first_name,family_name FROM driver WHERE doc=? AND first_name<>'' AND family_name<>''").bind(g.driver_doc).first<Row>();
    if (!names) throw new AppError(`Registra los nombres y los apellidos de ${g.driver_name} por separado en Entregas → Reparto → Conductores; SUNAT los pide así.`);
    const license = String(g.driver_license).replace(/[\s-]/g, '').toUpperCase();
    if (!/^[A-Z0-9]{9,10}$/.test(license)) throw new AppError(`La licencia de ${g.driver_name} debe tener 9 o 10 letras y dígitos (por ejemplo Q45678912). Corrígela en Conductores, anula este borrador y prepara uno nuevo.`);
    transport = {
      mode: '02', startDate: g.start_date, vehicles: [{ plate: g.vehicle_plate }],
      drivers: [{ documentType: /^\d{8}$/.test(g.driver_doc) ? '1' : '4', documentNumber: g.driver_doc, firstName: names.first_name, familyName: names.family_name, license }],
    };
  }
  const related = g.sale_id ? await db.prepare('SELECT type,series,number FROM fiscal_document WHERE sale_id=?').bind(g.sale_id).first<Row>() : null;
  const note = limit(g.note, 250, 'Observaciones');
  const reasonNote = limit(g.reason_note, 100, 'Detalle del motivo');
  return {
    series, number, issueDate, externalReference: g.id,
    ...(note ? { note } : {}),
    reason: { code: g.reason, ...(reasonNote ? { description: reasonNote } : {}) },
    recipient: { documentType: g.recipient_doc_type, documentNumber: g.recipient_doc, name: limit(g.recipient_name, 200, 'Destinatario') },
    ...(related && company?.ruc ? { relatedDocuments: [{ type: related.type, id: `${related.series}-${Number(related.number)}`, issuerRuc: company.ruc }] } : {}),
    origin: { ubigeo: g.origin_ubigeo, address: limit(g.origin_address, 200, 'Dirección de partida') },
    destination: { ubigeo: g.destination_ubigeo, address: limit(g.destination_address, 200, 'Dirección de llegada') },
    transport,
    grossWeight: { value: String(Math.round(Number(g.gross_weight_kg) * 1000) / 1000), unitCode: 'KGM' },
    ...(Number(g.packages) > 0 ? { packages: Number(g.packages) } : {}),
    // Internal codes longer than SUNAT allows are left out; the description identifies the goods.
    lines: lines(g).map((l) => ({ ...(l.code && l.code.length <= 30 ? { code: l.code } : {}), description: l.description, quantity: String(l.quantity), unitCode: l.unit })),
  };
}

async function guide(db: Database, actor: Actor, id: unknown) {
  if (!fiscalRoles.includes(actor.role)) throw new AppError('Tu rol no permite emitir guías electrónicas.', 403);
  const g = await db.prepare('SELECT * FROM transport_guide WHERE id=?').bind(text(id, 'Guía', 100)).first<Row>();
  if (!g) throw new AppError('Guía inexistente.', 404);
  return g;
}

/** Registers a draft in ApiFact with the next number of the T series. Does not send it to SUNAT. */
export async function issueGuide(db: Database, actor: Actor, input: Record<string, unknown>) {
  const g = await guide(db, actor, input.guide);
  if (g.status === 'Emitida') return { id: g.id, series: g.series, number: Number(g.number), status: g.sunat_status };
  if (g.status !== 'Borrador') throw new AppError('Solo se emite una guía en borrador.');
  const record = async (remote: Row, seriesCode: string, number: number, issuedOn: string) => {
    const now = new Date().toISOString(), status = typeof remote.status === 'string' ? remote.status : 'CREATED';
    await db.batch([
      db.prepare("UPDATE transport_guide SET status='Emitida',series=?,number=?,issued_on=?,apifact_id=?,sunat_status=?,sunat_response=?,issued_at=?,issued_by=? WHERE id=? AND status='Borrador'")
        .bind(seriesCode, number, issuedOn, remote.id, status, JSON.stringify(kept(remote)), now, actor.id, g.id),
      // The series always continues after the highest number used, also when adopting a remote guide.
      db.prepare("UPDATE fiscal_series SET next_number=GREATEST(next_number,?) WHERE type='09' AND series=?").bind(number + 1, seriesCode),
      db.prepare("UPDATE company_settings SET revision=revision+1 WHERE id='main'"),
    ]);
    return { id: g.id, series: seriesCode, number, status };
  };
  // A previous attempt may have been registered while its answer was lost: adopt it.
  const existing = await issuerRequest(`/v1/despatches?externalReference=${encodeURIComponent(g.id)}&limit=1`, { db });
  const found = existing.ok && Array.isArray(existing.body?.data) ? (existing.body.data as Row[])[0] : null;
  if (found?.id) {
    if (typeof found.series !== 'string' || !Number.isInteger(found.number)) throw new AppError('ApiFact tiene una guía para este borrador que no se puede leer. Revísala antes de continuar.', 409);
    return record(found, found.series, Number(found.number), String(found.issueDate ?? today()));
  }
  const series = await db.prepare("SELECT * FROM fiscal_series WHERE type='09' AND active ORDER BY rowid LIMIT 1").first<Row>();
  if (!series) throw new AppError('Configura una serie de guías de remisión (T001…) en Configuración → Series.');
  const number = Number(series.next_number), issuedOn = today();
  const body = await despatchBody(db, g, series.series, number, issuedOn);
  const created = await issuerRequest('/v1/despatches', { db, method: 'POST', body, idempotencyKey: `vf-${g.id}-${series.series}-${number}`.slice(0, 128) });
  if (!created.ok || !created.body?.id) {
    if (created.status === 409) throw new AppError(errorMessage(created.body, 'ApiFact indica que ese número de guía ya está usado. Actualiza y vuelve a intentar.'), 409);
    throw new AppError(errorMessage(created.body, `ApiFact rechazó la guía (${created.status}).`), created.status >= 400 && created.status < 500 ? 422 : 502);
  }
  return record(created.body, series.series, number, issuedOn);
}

/** Sends an issued guide to SUNAT, or follows its ticket. A guide is never sent twice. */
export async function followGuide(db: Database, actor: Actor, input: Record<string, unknown>, action: 'submit' | 'refresh') {
  const g = await guide(db, actor, input.guide);
  if (g.status !== 'Emitida') throw new AppError('Primero emite la guía.');
  if (action === 'submit' && g.sunat_status !== 'CREATED') throw new AppError('La guía ya fue enviada. Consulta su estado.');
  const path = `/v1/despatches/${g.apifact_id}`;
  const ticket = (g.sunat_response as Row | null)?.ticket;
  let result;
  if (action === 'submit' || ticket) {
    // ApiFact asks callers to confirm the SUNAT environment the deployment uses.
    const capabilities = await issuerRequest('/v1/issuer/capabilities', { db });
    const environment = capabilities.body?.environment;
    if (environment !== 'beta' && environment !== 'production') throw new AppError('ApiFact no informó su entorno SUNAT.', 502);
    result = await issuerRequest(`${path}/${action === 'submit' ? 'submit' : 'refresh'}`, { db, method: 'POST', body: { confirmEnvironment: environment }, timeout: 60000 });
  } else result = await issuerRequest(path, { db });
  if (!result.ok || !result.body) {
    if (result.body?.code === 'GRE_TRANSPORT_DISABLED')
      throw new AppError('ApiFact todavía no envía guías a SUNAT: no existe un entorno de pruebas y su operador debe activarlo. La guía conserva su número; envíala cuando esté habilitado.', 503);
    throw new AppError(errorMessage(result.body, `ApiFact no pudo ${action === 'submit' ? 'enviar' : 'consultar'} la guía (${result.status}).`), result.status >= 400 && result.status < 500 ? 422 : 502);
  }
  const status = typeof result.body.status === 'string' ? result.body.status : g.sunat_status;
  const qr = typeof result.body.qrLink === 'string' && result.body.qrLink.startsWith('https://') ? result.body.qrLink : g.qr_link;
  await db.batch([
    db.prepare('UPDATE transport_guide SET sunat_status=?,sunat_response=?,qr_link=? WHERE id=?').bind(status, JSON.stringify(kept(result.body)), qr ?? null, g.id),
    db.prepare("UPDATE company_settings SET revision=revision+1 WHERE id='main'"),
  ]);
  return { id: g.id, status };
}

/** XML (signed once sent, unsigned before) or SUNAT's CDR of an issued guide. */
export async function guideFile(db: Database, actor: Actor, id: string, kind: string) {
  if (!['Administrador', 'Contador', 'Vendedor'].includes(actor.role)) throw new AppError('Tu rol no permite descargar guías electrónicas.', 403);
  if (kind !== 'xml' && kind !== 'cdr') throw new AppError('Archivo inválido.');
  const g = await db.prepare('SELECT id,series,number,apifact_id FROM transport_guide WHERE id=?').bind(id).first<Row>();
  if (!g?.apifact_id) throw new AppError('La guía todavía no fue emitida.', 404);
  let result = await issuerRequest(`/v1/despatches/${g.apifact_id}/files/${kind}`, { db }), unsigned = false;
  if (kind === 'xml' && result.status === 404) { result = await issuerRequest(`/v1/despatches/${g.apifact_id}/files/unsigned-xml`, { db }); unsigned = result.ok; }
  if (!result.ok) throw new AppError(result.status === 404 ? (kind === 'cdr' ? 'SUNAT todavía no devolvió la constancia (CDR).' : 'El XML todavía no está disponible.') : errorMessage(result.body, 'ApiFact no entregó el archivo.'), result.status === 404 ? 404 : 502);
  const bytes = result.bytes ?? new TextEncoder().encode(JSON.stringify(result.body));
  return { bytes, type: result.type || 'application/octet-stream', filename: `${g.series}-${g.number}-${kind}${unsigned ? '-sin-firma' : ''}${kind === 'xml' ? '.xml' : '.zip'}` };
}

/**
 * client_id and client_secret of the company's application in Menú SOL ("Credenciales de API SUNAT"),
 * which guides need besides the certificate. ApiFact stores them encrypted; VegaFact keeps no copy.
 */
export async function setSunatApiCredentials(db: Database, actor: Actor, input: Record<string, unknown>) {
  if (actor.role !== 'Administrador') throw new AppError('Solo un administrador puede cargar las credenciales API de SUNAT.', 403);
  const clientId = text(input.clientId, 'client_id', 64);
  if (!/^[A-Za-z0-9-]{8,64}$/.test(clientId)) throw new AppError('client_id inválido: cópialo tal como aparece en Menú SOL.');
  const clientSecret = text(input.clientSecret, 'client_secret', 200);
  if (clientSecret.length < 8) throw new AppError('client_secret inválido.');
  const result = await issuerRequest('/v1/issuer/sunat-api-credentials', { db, method: 'PUT', body: { clientId, clientSecret } });
  if (!result.ok || !result.body) throw new AppError(errorMessage(result.body, `ApiFact no aceptó las credenciales (${result.status}).`), result.status === 400 ? 422 : 502);
  return { configured: true, clientId };
}
