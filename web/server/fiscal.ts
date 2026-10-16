import { createHash } from 'node:crypto';
import { AppError, date, newId, text, today } from './core.ts';
import type { Actor, Database } from './core.ts';
import { issuerRequest } from './apifact.ts';
import { validRuc } from '../lib/company.ts';
import { buildFiscalPdf } from './fiscal-pdf.ts';
import { creditReasons, isAcceptedStatus, isFinalStatus } from '../lib/sunat-status.ts';
// Rows from sale, client, product and fiscal tables.
// oxlint-disable-next-line typescript/no-explicit-any
type Row = Record<string, any>;

/** Roles that may issue and follow up electronic documents. */
export const fiscalRoles = ['Administrador', 'Contador'];

/** SUNAT unit codes supported by ApiFact for VegaFact's commercial units. */
const unitCodes: Record<string, string> = { 'm³': 'MTQ', kg: 'KGM', unidad: 'NIU', día: 'DAY', mes: 'MON', servicio: 'ZZ' };

const money = (cents: number) => (Math.round(cents) / 100).toFixed(2);
const decimal = (value: number) => String(Math.round(Number(value) * 1000) / 1000);


type Built = {
  sale: Row;
  type: '01' | '03';
  kind: 'sale' | 'rental-charge';
  customer: { documentType: '6' | '1'; documentNumber: string; name: string; address?: string };
  body: Record<string, unknown>;
};

/** Builds the ApiFact integration payload for an internal sale (without series and number). */
async function build(db: Database, saleId: string, dueDate: unknown): Promise<Built> {
  const sale = await db.prepare('SELECT s.*,c.doc,c.name AS client_name,c.address AS client_address FROM sale s JOIN client c ON c.id=s.client_id WHERE s.id=?').bind(saleId).first<Row>();
  if (!sale) throw new AppError('Venta inexistente.', 404);
  if (sale.state === 'Anulado') throw new AppError('No se emite un comprobante para una venta anulada.');
  const doc = String(sale.doc);
  const type: '01' | '03' = doc.length === 11 ? '01' : '03';
  if (type === '01' && !validRuc(doc)) throw new AppError('El RUC del cliente no es válido; corrígelo antes de emitir la factura.');
  if (type === '03' && !/^\d{8}$/.test(doc)) throw new AppError('La boleta requiere un DNI de 8 dígitos o un cliente con RUC para factura.');
  const lines = (
    await db
      .prepare('SELECT sl.*,p.unit,p.kind,p.tax_category FROM sale_line sl LEFT JOIN product p ON p.id=sl.product_id WHERE sl.sale_id=? ORDER BY sl.rowid')
      .bind(saleId)
      .all<Row>()
  ).results;
  if (!lines.length || lines.length > 100) throw new AppError('La venta debe tener entre 1 y 100 partidas para emitirse.');
  const fiscalLines = lines.map((l) => {
    // Lines without a product (rental periods, penalties, free concepts) are taxed services.
    const unitCode = !l.product_id || l.kind === 'Servicio' ? (unitCodes[l.unit] && l.unit !== 'unidad' ? unitCodes[l.unit] : 'ZZ') : unitCodes[l.unit];
    if (!unitCode) throw new AppError(`La unidad «${l.unit}» de ${l.description} no tiene código SUNAT admitido.`);
    if (Number(l.unit_price_cents) <= 0) throw new AppError(`La partida «${l.description}» no tiene valor; las partidas gratuitas no se admiten todavía.`);
    return {
      sku: String(l.product_id || 'SERVICIO').slice(0, 50),
      description: String(l.description).slice(0, 250),
      unitCode,
      quantity: decimal(l.quantity),
      unitValue: money(Number(l.unit_price_cents)),
      ...(Number(l.discount_cents) > 0 ? { discount: money(Number(l.discount_cents)) } : {}),
      taxCategory: l.tax_category || '10',
    };
  });
  const paid = Number((await db.prepare('SELECT COALESCE(SUM(amount_cents),0) AS n FROM payment WHERE sale_id=?').bind(saleId).first<Row>())?.n || 0);
  const outstanding = Number(sale.total_cents) - paid;
  const issueDate = today();
  let payment: Record<string, unknown> = { condition: 'Contado' };
  if (sale.payment_condition === 'Crédito' && outstanding > 0) {
    const due = date(dueDate, 'Vencimiento de la cuota');
    if (due <= issueDate) throw new AppError('El vencimiento de la cuota debe ser posterior a la fecha de emisión.');
    payment = { condition: 'Credito', outstanding: money(outstanding), installments: [{ amount: money(outstanding), dueDate: due }] };
  }
  const kind = (await db.prepare('SELECT id FROM rental_charge WHERE sale_id=?').bind(saleId).first()) ? 'rental-charge' : 'sale';
  const customer = {
    documentType: type === '01' ? ('6' as const) : ('1' as const),
    documentNumber: doc,
    name: String(sale.client_name).slice(0, 200),
    ...(sale.client_address ? { address: String(sale.client_address).slice(0, 200) } : {}),
  };
  return {
    sale,
    type,
    kind,
    customer,
    body: {
      type,
      issueDate,
      currency: 'PEN',
      source: { kind, reference: saleId },
      expectedTotals: { subtotal: money(sale.subtotal_cents), tax: money(sale.tax_cents), total: money(sale.total_cents) },
      payment,
      customer,
      lines: fiscalLines,
    },
  };
}

/** ApiFact reports domain errors in `message` and validation errors as `errors: [{ field, message }]`. */
export const errorMessage = (body: Record<string, unknown> | null, fallback: string) => {
  const errors = body && Array.isArray(body.errors)
    ? (body.errors as { field?: unknown; message?: unknown }[])
        .map((e) => (typeof e.field === 'string' && e.field ? `${e.field}: ` : '') + (typeof e.message === 'string' ? e.message : ''))
        .join('; ')
    : '';
  const message = body && (typeof body.message === 'string' ? body.message : Array.isArray(body.message) ? body.message.join('; ') : errors || (typeof body.error === 'string' ? body.error : ''));
  return message ? `ApiFact: ${message}` : fallback;
};

async function series(db: Database, type: string) {
  const row = await db.prepare('SELECT * FROM fiscal_series WHERE type=? AND active ORDER BY rowid LIMIT 1').bind(type).first<Row>();
  if (!row) throw new AppError(type === '01' ? 'Configura una serie de facturas (F001…) en Configuración.' : 'Configura una serie de boletas (B001…) en Configuración.');
  return row;
}

/**
 * Totals ApiFact computes for this sale compared with the totals recorded in VegaFact. A
 * difference blocks issuing: the sale must be reconciled explicitly, never adjusted silently.
 */
export async function previewFiscal(db: Database, actor: Actor, input: Record<string, unknown>) {
  if (!fiscalRoles.includes(actor.role)) throw new AppError('Tu rol no permite emitir comprobantes electrónicos.', 403);
  const built = await build(db, text(input.sale, 'Venta', 100), input.dueDate);
  const target = await series(db, built.type);
  // The integration preview rejects mismatching expected totals without returning its own; the generic
  // preview computes them so the difference can be shown. Neither reserves anything.
  const { expectedTotals: _expected, ...body } = built.body;
  const result = await issuerRequest('/v1/documents/preview', { db, method: 'POST', body: { ...body, series: target.series, number: Number(target.next_number) } });
  if (!result.ok || !result.body) throw new AppError(errorMessage(result.body, `ApiFact no pudo calcular el comprobante (${result.status}).`), result.status === 422 || result.status === 400 ? 422 : 502);
  const totals = result.body.totals as Record<string, string> | undefined;
  if (!totals) throw new AppError('ApiFact respondió sin totales.', 502);
  const expected = built.body.expectedTotals as Record<string, string>;
  const differences = (['subtotal', 'tax', 'total'] as const).filter((k) => totals[k] !== expected[k]).map((k) => ({ field: k, sale: expected[k], apifact: totals[k] }));
  return { type: built.type, series: target.series, number: Number(target.next_number), customer: built.customer, payment: built.body.payment, totals, expected, matches: differences.length === 0, differences };
}

/** Issues the electronic document for a sale. Number, record and remote creation happen in one transaction. */
export async function issueFiscal(db: Database, actor: Actor, input: Record<string, unknown>) {
  if (!fiscalRoles.includes(actor.role)) throw new AppError('Tu rol no permite emitir comprobantes electrónicos.', 403);
  const saleId = text(input.sale, 'Venta', 100);
  if (await db.prepare('SELECT id FROM fiscal_document WHERE sale_id=?').bind(saleId).first()) throw new AppError('Esta venta ya tiene un comprobante electrónico.', 409);
  const built = await build(db, saleId, input.dueDate);
  const now = new Date().toISOString();
  const record = async (remote: Row, payload: Record<string, unknown>, seriesCode: string, number: number) => {
    const id = newId('CPE');
    await db.batch([
      db.prepare('INSERT INTO fiscal_document (id,sale_id,type,series,number,issue_date,customer_doc,customer_name,subtotal_cents,tax_cents,total_cents,payload,apifact_id,status,response,created_at,updated_at,actor_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(
        id, saleId, built.type, seriesCode, number, payload.issueDate, built.customer.documentNumber, built.customer.name,
        built.sale.subtotal_cents, built.sale.tax_cents, built.sale.total_cents, JSON.stringify(payload), remote.id, remote.status || 'CREATED', JSON.stringify(remote), now, now, actor.id,
      ),
      db.prepare("UPDATE sale SET electronic_status='Emitido' WHERE id=?").bind(saleId),
      // The series always continues after the highest number used, also when adopting a remote document.
      db.prepare('UPDATE fiscal_series SET next_number=GREATEST(next_number,?) WHERE type=? AND series=?').bind(number + 1, built.type, seriesCode),
      db.prepare("UPDATE company_settings SET revision=revision+1 WHERE id='main'"),
    ]);
    return { id, series: seriesCode, number, status: remote.status || 'CREATED', apifactId: remote.id };
  };
  // A previous attempt may have been created remotely while its response was lost: adopt it.
  const existing = await issuerRequest(`/v1/integration/documents/${built.kind}/${encodeURIComponent(saleId)}`, { db });
  if (existing.ok && existing.body?.id) {
    const remote = existing.body;
    // ApiFact returns the issued request fields at the top level of the document.
    const payload = Object.fromEntries(['type', 'series', 'number', 'issueDate', 'currency', 'source', 'expectedTotals', 'payment', 'customer', 'lines'].map((k) => [k, remote[k]]));
    if (remote.type !== built.type || typeof remote.series !== 'string' || !Number.isInteger(remote.number))
      throw new AppError('ApiFact tiene un comprobante para esta venta que no coincide con ella. Revísalo antes de continuar.', 409);
    return record(remote, payload, remote.series, Number(remote.number));
  }
  const totalsCheck = await previewFiscal(db, actor, input);
  if (!totalsCheck.matches)
    throw new AppError(`Los importes de la venta no coinciden con el cálculo fiscal (${totalsCheck.differences.map((d) => `${d.field}: venta ${d.sale}, ApiFact ${d.apifact}`).join('; ')}). Concilia la venta antes de emitir.`, 409);
  const target = await series(db, built.type);
  const number = Number(target.next_number);
  const payload = { ...built.body, series: target.series, number };
  const created = await issuerRequest('/v1/integration/documents', { db, method: 'POST', body: payload, idempotencyKey: `vf-${saleId}-${target.series}-${number}`.replace(/[^A-Za-z0-9._:-]/g, '_').slice(0, 128) });
  if (!created.ok || !created.body?.id) {
    if (created.status === 409) throw new AppError(errorMessage(created.body, 'ApiFact indica que este número o esta venta ya están registrados. Actualiza y vuelve a intentar.'), 409);
    throw new AppError(errorMessage(created.body, `ApiFact rechazó el comprobante (${created.status}).`), created.status >= 400 && created.status < 500 ? 422 : 502);
  }
  return record(created.body, payload, target.series, number);
}

/** Sends an invoice to SUNAT (beta) or refreshes the state of any document from ApiFact. */
export async function followFiscal(db: Database, actor: Actor, input: Record<string, unknown>, action: 'submit' | 'refresh') {
  if (!fiscalRoles.includes(actor.role)) throw new AppError('Tu rol no permite gestionar comprobantes electrónicos.', 403);
  const doc = await db.prepare('SELECT * FROM fiscal_document WHERE id=?').bind(text(input.document, 'Comprobante', 100)).first<Row>();
  if (!doc || !doc.apifact_id) throw new AppError('Comprobante inexistente.', 404);
  // Invoices and their notes (series F) are sent one by one; receipts and their notes (series B) in the daily summary.
  if (action === 'submit' && !String(doc.series).startsWith('F')) throw new AppError('Las boletas y sus notas se informan a SUNAT mediante el resumen diario.');
  if (action === 'submit' && doc.status !== 'CREATED') throw new AppError('Solo se envía un comprobante que aún no fue enviado. Consulta su estado.');
  const result = await issuerRequest(action === 'submit' ? `/v1/documents/${doc.apifact_id}/submit` : `/v1/documents/${doc.apifact_id}`, action === 'submit' ? { db, method: 'POST', body: { confirmBeta: true }, timeout: 60000 } : { db });
  if (!result.ok || !result.body) throw new AppError(errorMessage(result.body, `ApiFact no pudo ${action === 'submit' ? 'enviar' : 'consultar'} el comprobante (${result.status}).`), result.status >= 400 && result.status < 500 ? 422 : 502);
  const status = String(result.body.status ?? doc.status);
  await db.batch([
    db.prepare('UPDATE fiscal_document SET status=?,response=?,updated_at=? WHERE id=?').bind(status, JSON.stringify(result.body), new Date().toISOString(), doc.id),
    db.prepare("UPDATE company_settings SET revision=revision+1 WHERE id='main'"),
  ]);
  return { id: doc.id, status };
}

/** XML or CDR of a document, as returned by ApiFact. */
export async function fiscalFile(db: Database, actor: Actor, id: string, kind: string) {
  if (!['Administrador', 'Contador', 'Vendedor'].includes(actor.role)) throw new AppError('Tu rol no permite descargar comprobantes electrónicos.', 403);
  if (!['xml', 'cdr', 'pdf'].includes(kind)) throw new AppError('Archivo inválido.');
  const doc = await db.prepare('SELECT * FROM fiscal_document WHERE id=?').bind(id).first<Row>();
  if (!doc?.apifact_id) throw new AppError('Comprobante inexistente.', 404);
  // The printed representation is built here from the issued payload; it does not need ApiFact.
  if (kind === 'pdf') {
    const company = await db.prepare("SELECT name,ruc,address FROM company_settings WHERE id='main'").first<Row>();
    // A credit note prints the customer and lines of the document it annuls.
    const reference = doc.type === '07' ? await db.prepare('SELECT * FROM fiscal_document WHERE id=?').bind(doc.reference_id).first<Row>() : null;
    const payload = (reference ?? doc).payload as Row;
    const bytes = await buildFiscalPdf({
      company: { name: String(company?.name ?? ''), ruc: String(company?.ruc ?? ''), address: String(company?.address ?? '') },
      type: doc.type, series: doc.series, number: Number(doc.number), issueDate: doc.issue_date, sale: doc.sale_id ?? reference?.sale_id,
      customer: payload.customer, payment: reference ? { condition: 'Contado' } : payload.payment, lines: payload.lines,
      note: reference ? { reference: `${reference.type === '01' ? 'Factura' : 'Boleta'} ${reference.series}-${String(reference.number).padStart(8, '0')}`, reasonCode: doc.reason_code, reason: creditReasons[doc.reason_code] ?? '', description: doc.note_description } : undefined,
      subtotalCents: Number(doc.subtotal_cents), taxCents: Number(doc.tax_cents), totalCents: Number(doc.total_cents),
      status: doc.status, beta: true,
    });
    return { bytes, type: 'application/pdf', filename: `${doc.series}-${String(doc.number).padStart(8, '0')}.pdf` };
  }
  let result = await issuerRequest(`/v1/documents/${doc.apifact_id}/files/${kind}`, { db });
  // Before it is sent the document is not signed yet; ApiFact still provides the unsigned XML.
  let unsigned = false;
  if (kind === 'xml' && result.status === 404) {
    result = await issuerRequest(`/v1/documents/${doc.apifact_id}/files/unsigned-xml`, { db });
    unsigned = result.ok;
  }
  if (!result.ok) throw new AppError(result.status === 404 ? (kind === 'cdr' ? 'SUNAT todavía no devolvió la constancia (CDR).' : 'El XML todavía no está disponible.') : errorMessage(result.body, 'ApiFact no entregó el archivo.'), result.status === 404 ? 404 : 502);
  const bytes = result.bytes ?? new TextEncoder().encode(JSON.stringify(result.body));
  return { bytes, type: result.type || 'application/octet-stream', filename: `${doc.series}-${doc.number}-${kind}${unsigned ? '-sin-firma' : ''}${kind === 'xml' ? '.xml' : '.zip'}` };
}

/** What the linked ApiFact issuer can do now: mode, beta credentials and certificate expiry. */
export async function fiscalStatus(db: Database, actor: Actor) {
  if (!fiscalRoles.includes(actor.role)) throw new AppError('Tu rol no permite ver la configuración fiscal.', 403);
  const result = await issuerRequest('/v1/issuer/capabilities', { db });
  if (!result.ok || !result.body) throw new AppError(errorMessage(result.body, `ApiFact no respondió su configuración (${result.status}).`), 502);
  const b = result.body;
  return {
    mode: typeof b.mode === 'string' ? b.mode : 'desconocido',
    credentialsConfigured: b.credentialsConfigured === true,
    // ApiFact reported canAttemptBetaSubmission before October 2026.
    canSubmit: b.canSubmit === true || b.canAttemptBetaSubmission === true,
    productionEnabled: b.productionEnabled === true,
    unsupported: Array.isArray(b.unsupported) ? b.unsupported.filter((u): u is string => typeof u === 'string') : [],
    environment: b.environment === 'production' ? 'production' : 'beta',
    // Dispatch guides: ApiFact sends them only once its operator enabled them (SUNAT has no test environment).
    guides: {
      enabled: (b.despatches as Row | undefined)?.enabled === true,
      apiCredentialsConfigured: (b.despatches as Row | undefined)?.apiCredentialsConfigured === true,
      canSubmit: (b.despatches as Row | undefined)?.canSubmit === true,
    },
  };
}

const pem = (value: unknown, label: string, kind: RegExp) => {
  if (typeof value !== 'string' || value.length < 100 || value.length > 16000 || !kind.test(value))
    throw new AppError(`${label}: sube el archivo en formato PEM.`);
  return value.trim() + '\n';
};

/**
 * Sends the beta signing certificate to ApiFact, which validates and encrypts it. VegaFact keeps no copy.
 * SUNAT beta always uses the public MODDATOS user; production credentials are not accepted yet.
 */
export async function setFiscalCredentials(db: Database, actor: Actor, input: Record<string, unknown>) {
  if (actor.role !== 'Administrador') throw new AppError('Solo un administrador puede cargar el certificado.', 403);
  const body = {
    solUser: 'MODDATOS', solPassword: 'MODDATOS',
    certificatePem: pem(input.certificate, 'Certificado', /-----BEGIN CERTIFICATE-----/),
    privateKeyPem: pem(input.privateKey, 'Clave privada', /-----BEGIN (RSA )?PRIVATE KEY-----/),
  };
  const result = await issuerRequest('/v1/issuer/credentials', { db, method: 'PUT', body });
  if (!result.ok || !result.body) throw new AppError(errorMessage(result.body, `ApiFact no aceptó el certificado (${result.status}).`), result.status === 400 ? 422 : 502);
  return { configured: true, expiresAt: typeof result.body.expiresAt === 'string' ? result.body.expiresAt.slice(0, 10) : null };
}

/** Receipts of one issue date, not yet sent, grouped into a daily summary in ApiFact. */
export async function createSummary(db: Database, actor: Actor, input: Record<string, unknown>) {
  if (!fiscalRoles.includes(actor.role)) throw new AppError('Tu rol no permite gestionar comprobantes electrónicos.', 403);
  const day = date(input.date, 'Fecha');
  if (day > today()) throw new AppError('La fecha del resumen no puede ser futura.');
  const docs = (await db.prepare(`SELECT id,apifact_id FROM fiscal_document d WHERE series LIKE 'B%' AND issue_date=? AND status='CREATED' AND apifact_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM fiscal_summary s WHERE d.id = ANY(s.documents)) ORDER BY id LIMIT 500`).bind(day).all<Row>()).results;
  if (!docs.length) throw new AppError('No hay boletas ni notas de boletas pendientes de resumen en esa fecha.');
  // The same receipts always give the same key, so a retry after a lost response returns the same summary.
  const key = `vf-rc-${day}-${createHash('sha256').update(docs.map((d) => d.id).join(',')).digest('hex').slice(0, 32)}`;
  const result = await issuerRequest('/v1/summaries', { db, method: 'POST', body: { referenceDate: day, documentIds: docs.map((d) => d.apifact_id) }, idempotencyKey: key });
  if (!result.ok || !result.body?.id) throw new AppError(errorMessage(result.body, `ApiFact no pudo crear el resumen (${result.status}).`), result.status >= 400 && result.status < 500 ? 422 : 502);
  const remote = result.body, id = newId('RC'), now = new Date().toISOString();
  await db.batch([
    db.prepare('INSERT INTO fiscal_summary (id,apifact_id,code,reference_date,documents,status,ticket,response,created_at,updated_at,actor_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(
      id, remote.id, typeof remote.code === 'string' ? remote.code : '', day, docs.map((d) => d.id), typeof remote.status === 'string' ? remote.status : 'CREATED', remote.ticket ?? null, JSON.stringify(remote), now, now, actor.id,
    ),
    db.prepare("UPDATE fiscal_document SET status='SUMMARY_RESERVED',updated_at=? WHERE id = ANY(?)").bind(now, docs.map((d) => d.id)),
    db.prepare("UPDATE company_settings SET revision=revision+1 WHERE id='main'"),
  ]);
  return { id, code: remote.code, documents: docs.length, status: remote.status };
}

/** Sends a summary to SUNAT (beta) or checks its ticket; a final result is copied to its receipts. */
export async function followSummary(db: Database, actor: Actor, input: Record<string, unknown>, action: 'submit' | 'refresh') {
  if (!fiscalRoles.includes(actor.role)) throw new AppError('Tu rol no permite gestionar comprobantes electrónicos.', 403);
  const summary = await db.prepare('SELECT * FROM fiscal_summary WHERE id=?').bind(text(input.summary, 'Resumen', 100)).first<Row>();
  if (!summary) throw new AppError('Resumen inexistente.', 404);
  const path = `/v1/summaries/${summary.apifact_id}`;
  // Without a ticket there is nothing to ask SUNAT; read ApiFact's state instead.
  const result = action === 'submit' ? await issuerRequest(`${path}/submit`, { db, method: 'POST', body: { confirmBeta: true }, timeout: 60000 })
    : summary.ticket ? await issuerRequest(`${path}/refresh`, { db, method: 'POST', body: { confirmBeta: true }, timeout: 60000 })
    : await issuerRequest(path, { db });
  if (!result.ok || !result.body) throw new AppError(errorMessage(result.body, `ApiFact no pudo ${action === 'submit' ? 'enviar' : 'consultar'} el resumen (${result.status}).`), result.status >= 400 && result.status < 500 ? 422 : 502);
  const status = String(result.body.status ?? summary.status), now = new Date().toISOString();
  await db.batch([
    db.prepare('UPDATE fiscal_summary SET status=?,ticket=?,response=?,updated_at=? WHERE id=?').bind(status, result.body.ticket ?? summary.ticket ?? null, JSON.stringify(result.body), now, summary.id),
    ...(isFinalStatus(status) ? [db.prepare('UPDATE fiscal_document SET status=?,updated_at=? WHERE id = ANY(?)').bind(status, now, summary.documents)] : []),
    db.prepare("UPDATE company_settings SET revision=revision+1 WHERE id='main'"),
  ]);
  return { id: summary.id, status };
}

/**
 * Credit note that annuls an accepted invoice or receipt in full (reason 01 or 06). ApiFact copies the
 * customer and lines of the original. The sale is then cancelled internally with "Anular venta".
 */
export async function issueCreditNote(db: Database, actor: Actor, input: Record<string, unknown>) {
  if (!fiscalRoles.includes(actor.role)) throw new AppError('Tu rol no permite emitir notas de crédito.', 403);
  const doc = await db.prepare('SELECT * FROM fiscal_document WHERE id=?').bind(text(input.document, 'Comprobante', 100)).first<Row>();
  if (!doc?.apifact_id || doc.type === '07') throw new AppError('Comprobante inexistente.', 404);
  if (await db.prepare("SELECT id FROM fiscal_document WHERE reference_id=? AND type='07'").bind(doc.id).first()) throw new AppError('Este comprobante ya tiene una nota de crédito.', 409);
  if (!isAcceptedStatus(String(doc.status)))
    throw new AppError(doc.type === '03' ? 'La boleta debe estar aceptada por SUNAT (con su resumen diario) antes de emitir la nota.' : 'La factura debe estar aceptada por SUNAT antes de emitir la nota.');
  const reasonCode = typeof input.reason === 'string' && input.reason in creditReasons ? input.reason : null;
  if (!reasonCode) throw new AppError('Elige el motivo de la nota de crédito.');
  const description = text(input.description, 'Sustento', 250);
  if (description.length < 3) throw new AppError('Explica el motivo de la nota en al menos 3 caracteres.');
  const now = new Date().toISOString();
  const record = async (remote: Row, seriesCode: string, number: number, issueDate: string, payload: Record<string, unknown>) => {
    const id = newId('NC');
    await db.batch([
      db.prepare('INSERT INTO fiscal_document (id,sale_id,type,series,number,issue_date,customer_doc,customer_name,subtotal_cents,tax_cents,total_cents,payload,apifact_id,status,response,created_at,updated_at,actor_id,reference_id,reason_code,note_description) VALUES (?,NULL,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(
        id, '07', seriesCode, number, issueDate, doc.customer_doc, doc.customer_name, doc.subtotal_cents, doc.tax_cents, doc.total_cents,
        JSON.stringify(payload), remote.id, remote.status || 'CREATED', JSON.stringify(remote), now, now, actor.id, doc.id, reasonCode, description,
      ),
      db.prepare("UPDATE fiscal_series SET next_number=GREATEST(next_number,?) WHERE type='07' AND series=?").bind(number + 1, seriesCode),
      db.prepare("UPDATE company_settings SET revision=revision+1 WHERE id='main'"),
    ]);
    return { id, series: seriesCode, number, status: remote.status || 'CREATED', sale: doc.sale_id };
  };
  // A previous attempt may have been registered while its answer was lost: adopt it.
  const linked = await issuerRequest(`/v1/documents/${doc.apifact_id}/notes`, { db });
  const prior = linked.ok && Array.isArray(linked.body?.notes) ? (linked.body.notes as Row[]).find((n) => n.type === '07' && !n.voided) : null;
  if (prior?.id) {
    const remote = await issuerRequest(`/v1/documents/${prior.id}`, { db });
    if (!remote.ok || !remote.body) throw new AppError('ApiFact tiene una nota para este comprobante que no se puede leer. Revísala antes de continuar.', 502);
    const r = remote.body;
    return record(r, String(r.series), Number(r.number), String(r.issueDate), { type: '07', series: r.series, number: r.number, issueDate: r.issueDate, referenceDocumentId: doc.apifact_id, reasonCode: (r.note as Row | undefined)?.reasonCode ?? reasonCode, description: (r.note as Row | undefined)?.description ?? description });
  }
  const prefix = String(doc.series)[0];
  const target = await db.prepare("SELECT * FROM fiscal_series WHERE type='07' AND active AND series LIKE ? ORDER BY rowid LIMIT 1").bind(prefix + '%').first<Row>();
  if (!target) throw new AppError(`Configura una serie de notas de crédito que empiece con ${prefix} (por ejemplo ${prefix}C01) en Configuración.`);
  const number = Number(target.next_number), issueDate = today();
  const payload = { type: '07', series: target.series, number, issueDate, referenceDocumentId: doc.apifact_id, reasonCode, description };
  const created = await issuerRequest('/v1/notes', { db, method: 'POST', body: payload, idempotencyKey: `vf-nc-${doc.id}-${target.series}-${number}`.replace(/[^A-Za-z0-9._:-]/g, '_').slice(0, 128) });
  if (!created.ok || !created.body?.id) {
    if (created.status === 409) throw new AppError(errorMessage(created.body, 'ApiFact indica que ese número de nota ya está usado. Actualiza y vuelve a intentar.'), 409);
    throw new AppError(errorMessage(created.body, `ApiFact rechazó la nota de crédito (${created.status}).`), created.status >= 400 && created.status < 500 ? 422 : 502);
  }
  return record(created.body, target.series, number, issueDate, payload);
}
