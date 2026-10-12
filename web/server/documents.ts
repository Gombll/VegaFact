import { AppError, text } from './core.ts';
import { technicalRoles } from '../lib/maintenance.ts';
import type { Actor, Database } from './core.ts';
import { buildPdf } from './pdf.ts';
import { serviceOrderPdf } from './service-documents.ts';
import type { PdfSource } from './pdf.ts';
// Each projection joins a different source document with its client.
// oxlint-disable-next-line typescript/no-explicit-any
type Row = Record<string, any>;
export interface Storage {
  put(key: string, value: Uint8Array, options?: unknown): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  delete(key: string): Promise<unknown>;
}
const financialRoles = ['Administrador', 'Vendedor', 'Contador'];
/** Without a kind: whether the actor may use documents at all; with a kind: that kind specifically. */
export function allowDocuments(actor: Actor, kind?: string) {
  if (!kind) {
    if (![...financialRoles, ...technicalRoles].includes(actor.role))
      throw new AppError('Tu rol no permite acceder a documentos.', 403);
    return;
  }
  if (kind === 'service-order') {
    if (!technicalRoles.includes(actor.role)) throw new AppError('Tu rol no permite acceder a documentos técnicos.', 403);
    return;
  }
  if (['purchase', 'purchase-payment'].includes(kind) && !['Administrador', 'Contador'].includes(actor.role)) throw new AppError('Tu rol no permite acceder a documentos de compras.', 403);
  if (!financialRoles.includes(actor.role))
    throw new AppError(
      'Tu rol no permite acceder a documentos financieros.',
      403,
    );
}
export async function documentSource(
  db: Database,
  actor: Actor,
  kind: string,
  id: string,
): Promise<{ source: PdfSource; revision: number }> {
  allowDocuments(actor, kind);
  if (
    ![
      'sale',
      'quote',
      'rental',
      'payment',
      'refund',
      'cash',
      'guarantee',
      'purchase',
      'purchase-payment',
      'client-statement',
    ].includes(kind)
  )
    throw new AppError('Tipo de documento inválido.');
  const company = await db
    .prepare("SELECT * FROM company_settings WHERE id='main'")
    .first<Row>();
  if (!company) throw new AppError('Empresa sin configurar.', 503);
  let record: Row | null = null,
    rows: PdfSource['rows'] = [],
    notes: string[] = [],
    subtotal = 0,
    tax = 0,
    total = 0,
    title = '';
  if (kind === 'purchase' || kind === 'purchase-payment') {
    record = await db.prepare(kind === 'purchase'
      ? 'SELECT p.*,s.name AS client_name,s.doc AS client_doc,s.address AS client_address FROM purchase p JOIN supplier s ON s.id=p.supplier_id WHERE p.id=?'
      : 'SELECT pp.*,p.reference AS invoice,s.name AS client_name,s.doc AS client_doc,s.address AS client_address FROM purchase_payment pp JOIN purchase p ON p.id=pp.purchase_id JOIN supplier s ON s.id=p.supplier_id WHERE pp.id=?').bind(id).first<Row>();
    if (!record) throw new AppError('Registro de compra no encontrado.', 404);
    if (kind === 'purchase') {
      title = record.state === 'Anulada' ? 'Compra ANULADA' : 'Registro de compra';
      subtotal = record.subtotal_cents / 100; tax = record.tax_cents / 100; total = record.total_cents / 100;
      rows = (await db.prepare('SELECT description,quantity,price_cents/100.0 AS price,0 AS discount,total_cents/100.0 AS total FROM purchase_line WHERE purchase_id=? ORDER BY rowid').bind(id).all<PdfSource['rows'][number]>()).results;
      const returns = (await db.prepare('SELECT id,date,reason,total_cents FROM purchase_return WHERE purchase_id=? ORDER BY rowid').bind(id).all<Row>()).results;
      const refunds = (await db.prepare('SELECT date,amount_cents,method FROM supplier_refund WHERE purchase_id=? ORDER BY rowid').bind(id).all<Row>()).results;
      notes = [
        'Comprobante del proveedor: ' + record.reference,
        record.order_id ? 'Recepción de la orden de compra ' + record.order_id : '',
        'Vencimiento: ' + record.due_date,
        record.note || '',
        record.cancel_reason ? 'Anulación: ' + record.cancel_reason : '',
        ...returns.map((r) => `Devolución ${r.id} del ${r.date}: S/ ${(r.total_cents / 100).toFixed(2)} (incluye su parte de impuesto) · ${r.reason}`),
        ...refunds.map((r) => `Reembolso del proveedor del ${r.date}: S/ ${(r.amount_cents / 100).toFixed(2)} · ${r.method}`),
        returns.length ? `Total después de devoluciones: S/ ${((record.total_cents - returns.reduce((n, r) => n + Number(r.total_cents), 0)) / 100).toFixed(2)}` : '',
        'Registro interno. No sustituye el comprobante emitido por el proveedor.',
      ].filter(Boolean);
    } else {
      title = 'Constancia de pago a proveedor'; total = subtotal = record.amount_cents / 100;
      rows = [{ description: 'Pago de compra ' + record.purchase_id + ' · ' + record.invoice, quantity: 1, price: total, discount: 0, total }];
      notes = ['Medio: ' + record.method, 'Referencia: ' + (record.reference || 'Sin referencia'), 'Constancia interna de un pago registrado. No ejecuta transferencias bancarias.'];
    }
  }
  if (kind === 'guarantee') {
    record = await db
      .prepare(
        'SELECT t.*,g.rental_id,c.name AS client_name,c.doc AS client_doc,c.address AS client_address,p.sale_id,u.name AS actor FROM guarantee_transaction t JOIN guarantee g ON g.id=t.guarantee_id JOIN client c ON c.id=g.client_id JOIN app_user u ON u.id=t.actor_id LEFT JOIN payment p ON p.id=t.payment_id WHERE t.id=?',
      )
      .bind(id)
      .first<Row>();
    if (!record)
      throw new AppError('Operación de garantía no encontrada.', 404);
    title =
      record.kind === 'Aplicación'
        ? 'Aplicación de garantía'
        : 'Devolución de garantía';
    total = subtotal = record.amount_cents / 100;
    rows = [
      {
        description: title + ' ' + record.guarantee_id,
        quantity: 1,
        price: total,
        discount: 0,
        total,
      },
    ];
    notes = [
      'Alquiler: ' + record.rental_id,
      record.sale_id
        ? 'Aplicado al documento: ' + record.sale_id
        : 'Medio de devolución: ' + record.method,
      'Responsable: ' + record.actor,
      'Referencia: ' + (record.note || 'Sin referencia'),
      'Constancia de una operación registrada. No ejecuta transferencias bancarias.',
    ];
  }
  if (kind === 'cash') {
    record = await db
      .prepare(
        "SELECT c.*,u.name AS client_name,'' AS client_doc,'' AS client_address FROM cash_session c JOIN app_user u ON u.id=c.actor_id WHERE c.id=? AND c.closed_at IS NOT NULL",
      )
      .bind(id)
      .first<Row>();
    if (!record)
      throw new AppError('Cierra la caja antes de generar el acta.', 400);
    title = 'Acta de cierre de caja';
    const entries = await db
      .prepare(
        'SELECT * FROM cash_entry WHERE session_id=? ORDER BY created_at,rowid',
      )
      .bind(id)
      .all<Row>();
    rows = [
      {
        description: 'Fondo inicial',
        quantity: 1,
        price: record.opening_cents / 100,
        discount: 0,
        total: record.opening_cents / 100,
      },
      ...entries.results.map((e) => ({
        description: e.kind + ' - ' + e.note,
        quantity: 1,
        price: e.amount_cents / 100,
        discount: 0,
        total: e.amount_cents / 100,
      })),
    ];
    total = subtotal = record.expected_cents / 100;
    notes = [
      'Apertura: ' + record.opened_at + '. Cierre: ' + record.closed_at,
      'Efectivo esperado: S/ ' + (record.expected_cents / 100).toFixed(2),
      'Efectivo contado: S/ ' + (record.counted_cents / 100).toFixed(2),
      'Diferencia: S/ ' +
        ((record.counted_cents - record.expected_cents) / 100).toFixed(2),
      'Observación: ' + (record.note || 'Sin observaciones'),
      'Acta interna de efectivo. No incluye transferencias ni tarjetas.',
    ];
  }
  if (kind === 'sale' || kind === 'quote') {
    const table = kind === 'sale' ? 'sale' : 'quote';
    record = await db
      .prepare(
        `SELECT d.*,c.name AS client_name,c.doc AS client_doc,c.address AS client_address FROM ${table} d JOIN client c ON c.id=d.client_id WHERE d.id=?`,
      )
      .bind(id)
      .first<Row>();
    if (!record) throw new AppError('Documento no encontrado.', 404);
    const lineRows = await db
      .prepare(`SELECT * FROM ${table}_line WHERE ${table}_id=? ORDER BY rowid`)
      .bind(id)
      .all<Row>();
    rows = lineRows.results.map((l) => ({
      description: l.description,
      quantity: l.quantity,
      price: l.unit_price_cents / 100,
      discount: l.discount_cents / 100,
      total: l.total_cents / 100,
    }));
    if (!rows.length)
      rows = [
        {
          description: record.concept,
          quantity: 1,
          price: record.total_cents / 100,
          discount: 0,
          total: record.total_cents / 100,
        },
      ];
    subtotal =
      kind === 'sale'
        ? record.subtotal_cents / 100
        : rows.reduce((n, l) => n + l.total, 0);
    total = record.total_cents / 100;
    tax = total - subtotal;
    title = kind === 'sale' ? 'Comprobante de venta interno' : 'Cotización';
    notes = [
      kind === 'sale'
        ? 'Condición de pago: ' + record.payment_condition
        : 'Propuesta comercial sujeta a aceptación.',
      'Este documento no reemplaza un comprobante electrónico autorizado.',
    ];
    if (kind === 'sale' && record.state === 'Anulado') {
      const cancellation = await db
        .prepare('SELECT reason,date FROM sale_cancellation WHERE sale_id=?')
        .bind(id)
        .first<Row>();
      title = 'ANULADO - Comprobante interno';
      notes.unshift(
        'Anulado el ' +
          cancellation?.date +
          '. Motivo: ' +
          cancellation?.reason,
        'Sin saldo exigible. Los importes se conservan como historial.',
      );
    }
  }
  if (kind === 'refund') {
    record = await db
      .prepare(
        'SELECT r.*,c.name AS client_name,c.doc AS client_doc,c.address AS client_address FROM refund r JOIN sale s ON s.id=r.sale_id JOIN client c ON c.id=s.client_id WHERE r.id=?',
      )
      .bind(id)
      .first<Row>();
    if (!record) throw new AppError('Reembolso no encontrado.', 404);
    title = 'Constancia de reembolso';
    total = subtotal = record.amount_cents / 100;
    rows = [
      {
        description: 'Devolución del pago de ' + record.sale_id,
        quantity: 1,
        price: total,
        discount: 0,
        total,
      },
    ];
    notes = [
      'Medio: ' + record.method,
      'Referencia: ' + (record.reference || 'Sin referencia'),
      'Constancia del reembolso registrado; no realiza una transferencia bancaria.',
    ];
  }
  if (kind === 'payment') {
    record = await db
      .prepare(
        'SELECT p.*,c.name AS client_name,c.doc AS client_doc,c.address AS client_address FROM payment p JOIN client c ON c.id=p.client_id WHERE p.id=?',
      )
      .bind(id)
      .first<Row>();
    if (!record) throw new AppError('Pago no encontrado.', 404);
    title = 'Constancia de pago';
    total = subtotal = record.amount_cents / 100;
    rows = [
      {
        description: 'Pago del comprobante ' + record.sale_id,
        quantity: 1,
        price: total,
        discount: 0,
        total,
      },
    ];
    notes = [
      'Medio de pago: ' + record.method,
      'Referencia: ' + (record.reference || 'Sin referencia'),
      'Constancia del registro de pago. No realiza una transferencia bancaria.',
    ];
  }
  if (kind === 'rental') {
    record = await db
      .prepare(
        'SELECT r.*,c.name AS client_name,c.doc AS client_doc,c.address AS client_address FROM rental r JOIN client c ON c.id=r.client_id WHERE r.id=?',
      )
      .bind(id)
      .first<Row>();
    if (!record) throw new AppError('Alquiler no encontrado.', 404);
    const assignments = await db
      .prepare(
        'SELECT r.*,b.gas,b.capacity FROM rental r JOIN bottle b ON b.id=r.bottle_id WHERE r.contract_id=? ORDER BY r.bottle_id',
      )
      .bind(record.contract_id)
      .all<Row>();
    title = 'Contrato de alquiler de cilindros';
    rows = assignments.results.map((r) => ({
      description: `${r.bottle_id} - ${r.gas} - ${r.capacity}. Tarifa por ${r.period}.`,
      quantity: 1,
      price: r.rate_cents / 100,
      discount: 0,
      total: r.rate_cents / 100,
    }));
    total = subtotal = rows.reduce((n, l) => n + l.total, 0);
    notes = [
      'Contrato: ' + record.contract_id,
      `Entrega prevista: ${record.start_date}. Devolución prevista: ${record.end_date}.`,
      'Dirección de entrega: ' + record.address,
      'Condiciones: ' +
        (record.conditions || 'Sin condiciones adicionales registradas.'),
      'Los importes corresponden a la tarifa por período de cada cilindro. No representan el total liquidado del alquiler.',
      company.contract_terms ? 'Condiciones generales: ' + company.contract_terms : '',
    ].filter(Boolean);
  }
  let summaryRows: PdfSource['summary'];
  if (kind === 'client-statement') {
    record = await db
      .prepare("SELECT c.*,c.name AS client_name,c.doc AS client_doc,c.address AS client_address,to_char(current_timestamp AT TIME ZONE 'America/Lima','YYYY-MM-DD') AS date FROM client c WHERE c.id=?")
      .bind(id)
      .first<Row>();
    if (!record) throw new AppError('Cliente no encontrado.', 404);
    // Charges are valid internal documents; credits are payments applied to them. Cancelled documents are excluded.
    const entries = (
      await db
        .prepare(
          "SELECT s.date,s.id AS ref,s.concept AS detail,s.total_cents AS amount,0 AS ord FROM sale s WHERE s.client_id=? AND s.state<>'Anulado' UNION ALL SELECT p.date,p.sale_id AS ref,p.method || CASE WHEN p.reference<>'' THEN ' · ' || p.reference ELSE '' END AS detail,-p.amount_cents AS amount,1 AS ord FROM payment p JOIN sale s ON s.id=p.sale_id WHERE p.client_id=? AND s.state<>'Anulado' ORDER BY 1,5,2",
        )
        .bind(id, id)
        .all<Row>()
    ).results;
    let running = 0;
    rows = entries.map((e) => {
      running += Number(e.amount);
      const amount = Number(e.amount) / 100;
      return {
        description: `${e.date} · ${amount >= 0 ? 'Cargo' : 'Abono'} ${e.ref} · ${e.detail} · Saldo S/ ${(running / 100).toFixed(2)}`,
        quantity: 1,
        price: amount,
        discount: 0,
        total: amount,
      };
    });
    const charges = entries.filter((e) => Number(e.amount) > 0).reduce((n, e) => n + Number(e.amount), 0) / 100;
    const credits = -entries.filter((e) => Number(e.amount) < 0).reduce((n, e) => n + Number(e.amount), 0) / 100;
    title = 'Estado de cuenta';
    total = charges - credits;
    summaryRows = [['Cargos', charges], ['Abonos', credits], ['SALDO', total]];
    const held = await db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS n FROM guarantee WHERE client_id=? AND state='Retenida'").bind(id).first<Row>();
    const rentals = await db.prepare("SELECT COUNT(*) AS n FROM rental WHERE client_id=? AND state='Activo'").bind(id).first<Row>();
    notes = [
      `Límite de crédito: ${Number(record.credit_cents) > 0 ? 'S/ ' + (Number(record.credit_cents) / 100).toFixed(2) : 'sin límite'}.`,
      `Alquileres activos: ${Number(rentals?.n || 0)} · Garantías retenidas: S/ ${(Number(held?.n || 0) / 100).toFixed(2)} (no se descuentan del saldo).`,
      'Incluye comprobantes internos vigentes y sus pagos; los documentos anulados y sus reembolsos se consultan por separado.',
    ];
  }
  return {
    revision: Number(company.revision),
    source: {
      kind,
      title,
      id,
      date: record!.date || record!.start_date,
      company: {
        name: company.name,
        ruc: company.ruc,
        address: company.address,
      },
      client: {
        name: record!.client_name,
        doc: record!.client_doc,
        address: record!.client_address,
      },
      rows,
      subtotal,
      tax,
      total,
      notes,
      summary: summaryRows,
    },
  };
}
export async function createDocument(
  db: Database,
  storage: Storage,
  actor: Actor,
  input: unknown,
) {
  allowDocuments(actor);
  const p = input as Record<string, unknown>;
  if (!p || typeof p !== 'object') throw new AppError('Solicitud inválida.');
  const id = text(p.requestId, 'Identificador', 80);
  if (!/^[a-zA-Z0-9-]{12,80}$/.test(id))
    throw new AppError('Identificador inválido.');
  const kind = text(p.kind, 'Tipo', 20),
    sourceId = text(p.sourceId, 'Registro', 100);
  allowDocuments(actor, kind);
  const prior = await db
    .prepare('SELECT * FROM document WHERE id=?')
    .bind(id)
    .first<Row>();
  if (prior) {
    if (prior.kind !== kind || prior.source_id !== sourceId)
      throw new AppError('Identificador utilizado por otro documento.', 409);
    return {
      id: prior.id,
      url: '/api/documents/' + prior.id,
      filename: prior.filename,
    };
  }
  const { bytes, revision } =
    kind === 'service-order'
      ? await serviceOrderPdf(db, sourceId)
      : await documentSource(db, actor, kind, sourceId).then(async ({ source, revision }) => ({ bytes: await buildPdf(source), revision }));
  const sha = Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', bytes as BufferSource),
    ),
  )
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
  const filename = `${kind}-${sourceId.replace(/[^a-zA-Z0-9-]/g, '_')}.pdf`,
    key = 'documents/' + id + '.pdf';
  await storage.put(key, bytes, {
    httpMetadata: { contentType: 'application/pdf' },
  });
  try {
    await db.batch([
      db
        .prepare(
          'INSERT INTO command_log (id,actor_id,action,payload_hash,expected_revision,created_at) VALUES (?,?,?,?,?,?)',
        )
        .bind(
          id,
          actor.id,
          'Documento ' + kind,
          sha,
          revision,
          new Date().toISOString(),
        ),
      db
        .prepare(
          'INSERT INTO document (id,kind,source_id,source_revision,storage_key,sha256,filename,created_at,actor_id) VALUES (?,?,?,?,?,?,?,?,?)',
        )
        .bind(
          id,
          kind,
          sourceId,
          revision,
          key,
          sha,
          filename,
          new Date().toISOString(),
          actor.id,
        ),
      db.prepare(
        "UPDATE company_settings SET revision=revision+1 WHERE id='main'",
      ),
    ]);
  } catch (error) {
    const exists = await db
      .prepare('SELECT id FROM document WHERE id=?')
      .bind(id)
      .first();
    if (!exists) await storage.delete(key);
    if (String(error).includes('stale_revision'))
      throw new AppError(
        'Los datos cambiaron mientras se generaba el PDF. Intenta nuevamente.',
        409,
      );
    throw error;
  }
  return { id, url: '/api/documents/' + id, filename };
}
