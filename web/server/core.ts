import { technicalRoles } from '../lib/maintenance.ts';
import { mailConfigured } from './mail.ts';
export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
export interface Database {
  prepare(sql: string): Statement;
  batch<T = Record<string, unknown>>(
    statements: Statement[],
  ): Promise<{ results: T[] }[]>;
}
export type Actor = {
  id: string;
  subject: string;
  name: string;
  email: string;
  role: string;
  state: string;
};
export class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export const roles = [
  'Administrador',
  'Vendedor',
  'Almacenero',
  'Técnico',
  'Contador',
];
export const rolePages: Record<string, string[]> = {
  Administrador: [
    'Resumen',
    'Clientes',
    'Ventas',
    'Cotizaciones',
    'Alquileres',
    'Botellas',
    'Inventario',
    'Entregas',
    'Devoluciones',
    'Mantenimiento',
    'Cobros',
    'Reportes',
    'Configuración',
  ],
  Vendedor: [
    'Resumen',
    'Clientes',
    'Ventas',
    'Cotizaciones',
    'Alquileres',
    'Botellas',
    'Inventario',
    'Entregas',
    'Devoluciones',
    'Cobros',
    'Reportes',
  ],
  Almacenero: [
    'Resumen',
    'Botellas',
    'Inventario',
    'Alquileres',
    'Entregas',
    'Devoluciones',
  ],
  Técnico: ['Resumen', 'Botellas', 'Inventario', 'Mantenimiento'],
  Contador: ['Resumen', 'Clientes', 'Ventas', 'Cobros', 'Reportes'],
};
export function text(
  value: unknown,
  name: string,
  max = 300,
  optional = false,
): string {
  if (
    typeof value !== 'string' ||
    (!optional && !value.trim()) ||
    value.length > max
  )
    throw new AppError(`${name}: ingresa un texto válido.`);
  return value.trim();
}
export function number(
  value: unknown,
  name: string,
  min = 0,
  max = 1e9,
): number {
  if (typeof value !== 'string' && typeof value !== 'number')
    throw new AppError(`${name}: número requerido.`);
  const n = Number(value);
  if (value === '' || !Number.isFinite(n) || n < min || n > max)
    throw new AppError(`${name}: valor fuera de rango.`);
  return n;
}
export function cents(value: unknown, name = 'Importe', min = 0): number {
  const n = number(value, name, min, 1e9);
  if (Math.abs(n * 100 - Math.round(n * 100)) > 0.00001)
    throw new AppError(`${name}: usa como máximo dos decimales.`);
  return Math.round(n * 100);
}
export function date(value: unknown, name = 'Fecha'): string {
  const s = text(value, name, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    !Number.isFinite(Date.parse(s + 'T12:00:00Z')) ||
    new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) !== s
  )
    throw new AppError(`${name}: fecha inválida.`);
  return s;
}
export const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export function choice(value: unknown, values: readonly string[], name: string): string {
  if (typeof value !== 'string' || !values.includes(value))
    throw new AppError(`${name}: opción inválida.`);
  return value;
}
export const newId = (prefix: string) => prefix + '-' + crypto.randomUUID();
export async function authenticate(_db: Database, _headers: Headers): Promise<Actor> {
  return (await import('./db.ts')).requestActor();
}
const permissions: Record<string, string[]> = {
  Conductor: ['Almacenero'],
  'Ruta de reparto': ['Almacenero'],
  'Iniciar reparto': ['Almacenero'],
  'Finalizar reparto': ['Almacenero'],
  'Cancelar ruta': ['Almacenero'],
  Vehículo: ['Almacenero'],
  'Incidencia de entrega': ['Almacenero'],
  'Reprogramar entrega': ['Almacenero'],
  Transportista: ['Almacenero'],
  'Guía de remisión': ['Almacenero', 'Vendedor'],
  'Anular guía': ['Almacenero'],
  Almacén: [],
  'Transferencia de stock': ['Almacenero'],
  'Conteo físico': ['Almacenero'],
  Proveedor: ['Contador'],
  Compra: ['Contador'],
  'Pago a proveedor': ['Contador'],
  'Anular compra': ['Contador'],
  'Orden de compra': ['Contador'],
  'Cerrar orden': ['Contador'],
  'Anular orden': ['Contador'],
  'Devolución a proveedor': ['Contador'],
  'Reembolso de proveedor': ['Contador'],
  Cliente: ['Vendedor'],
  'Dirección de cliente': ['Vendedor'],
  'Quitar dirección': ['Vendedor'],
  Botella: ['Almacenero'],
  Venta: ['Vendedor'],
  Cotización: ['Vendedor'],
  'Convertir cotización': ['Vendedor'],
  Alquiler: ['Vendedor'],
  Renovar: ['Vendedor'],
  'Cargo de alquiler': ['Vendedor', 'Contador'],
  'Anular venta': ['Contador'],
  Reembolso: ['Contador'],
  'Abrir caja': ['Contador'],
  'Movimiento de caja': ['Contador'],
  'Cerrar caja': ['Contador'],
  Producto: ['Almacenero'],
  Movimiento: ['Almacenero'],
  Pago: ['Vendedor', 'Contador'],
  Garantía: ['Vendedor', 'Contador'],
  'Devolver garantía': ['Contador'],
  'Aplicar garantía': ['Contador'],
  'Generar penalidad': ['Contador'],
  Entrega: ['Almacenero'],
  'Confirmar entrega': ['Almacenero'],
  Devolución: ['Almacenero'],
  Mantenimiento: ['Técnico'],
  'Resultado técnico': ['Técnico'],
  Usuario: [],
  Empresa: [],
  'Estado usuario': [],
  'Serie fiscal': [],
};
export function authorize(actor: Actor, action: string) {
  if (!(action in permissions)) throw new AppError('Operación no reconocida.');
  if (
    actor.role !== 'Administrador' &&
    !permissions[action].includes(actor.role)
  )
    throw new AppError('Tu rol no permite esta operación.', 403);
}
export async function readState(db: Database, actor: Actor) {
  const finance = ['Administrador', 'Vendedor', 'Contador'].includes(
      actor.role,
    ),
    admin = actor.role === 'Administrador',
    purchasing = ['Administrador', 'Contador'].includes(actor.role),
    technical = technicalRoles.includes(actor.role);
  // Each role lists only the document kinds it may open (see allowDocuments).
  const documentKinds =
    [
      finance ? '' : "kind = 'service-order'",
      purchasing ? '' : "kind NOT IN ('purchase','purchase-payment')",
      technical ? '' : "kind <> 'service-order'",
    ]
      .filter(Boolean)
      .join(' AND ') || 'true';
  const queries = [
    "SELECT *,next_sale AS nextSale FROM company_settings WHERE id='main'",
    'SELECT b.*,b.last_test AS lastTest,b.next_inspection AS nextInspection,b.gross_weight_kg AS grossWeight FROM bottle b ORDER BY b.id',
    finance
      ? 'SELECT id,doc,name,contact,address,ubigeo,email,phone,credit_cents/100.0 AS credit,0 AS debt FROM client ORDER BY name'
      : 'SELECT id,doc,name,contact,address,ubigeo,0 AS debt FROM client ORDER BY name',
    `SELECT r.id,c.name AS client,c.id AS clientId,r.bottle_id AS bottle,r.contract_id AS contract,r.start_date AS start,r.end_date AS end,CASE WHEN r.state='Activo' AND r.end_date<date('now','-5 hours') THEN 'Vencido' ELSE r.state END AS state,${finance ? 'r.rate_cents/100.0' : '0'} AS rate,r.period,r.address,r.conditions FROM rental r JOIN client c ON c.id=r.client_id ORDER BY r.start_date DESC`,
    finance
      ? 'SELECT s.id,c.name AS client,c.id AS clientId,s.concept,s.total_cents/100.0 AS total,s.state,s.date,s.subtotal_cents/100.0 AS subtotal,s.tax_cents/100.0 AS tax,s.electronic_status AS electronic FROM sale s JOIN client c ON c.id=s.client_id ORDER BY s.date DESC'
      : 'SELECT id FROM sale WHERE 0',
    finance
      ? 'SELECT q.id,c.name AS client,c.id AS clientId,q.concept,q.total_cents/100.0 AS total,q.state,q.date,q.sale_id AS saleId FROM quote q JOIN client c ON c.id=q.client_id ORDER BY q.date DESC'
      : 'SELECT id FROM quote WHERE 0',
    'SELECT id,name,unit,stock,minimum,price_cents/100.0 AS price,kind,gas,tax_category AS taxCategory,unit_weight_kg AS unitWeight FROM product ORDER BY name',
    'SELECT id,date,product_id AS item,type,quantity,balance,reference FROM movement ORDER BY date DESC,rowid DESC',
    finance
      ? 'SELECT p.id,p.date,p.sale_id AS sale,c.name AS client,p.amount_cents/100.0 AS amount,p.method,p.reference FROM payment p JOIN client c ON c.id=p.client_id ORDER BY p.date DESC'
      : 'SELECT id FROM payment WHERE 0',
    finance
      ? "SELECT g.id,g.rental_id AS rental,c.id AS clientId,c.name AS client,g.amount_cents/100.0 AS amount,g.state,g.date,g.method,CASE WHEN g.state='Retenida' THEN (g.amount_cents-COALESCE((SELECT SUM(amount_cents) FROM guarantee_transaction WHERE guarantee_id=g.id),0))/100.0 ELSE 0 END AS remaining FROM guarantee g JOIN client c ON c.id=g.client_id ORDER BY g.date DESC"
      : 'SELECT id FROM guarantee WHERE 0',
    `SELECT id,bottle_id AS bottle,type,technician,date,state,result,${finance ? 'cost_cents/100.0' : '0'} AS cost,next_date AS nextDate,checks,test_pressure AS testPressure,permanent_expansion AS permanentExpansion,disposition,completed_date AS completedDate FROM service_order ORDER BY date DESC`,
    `SELECT d.id,d.rental_id AS rental,d.bottle_id AS bottle,c.name AS client,d.address,d.responsible,d.date,d.state,d.condition,d.residual,${finance ? 'd.penalty_cents/100.0' : '0'} AS penalty FROM delivery d JOIN client c ON c.id=d.client_id ORDER BY d.date DESC`,
    'SELECT id,bottle_id AS bottle,date,action,location,note FROM bottle_history ORDER BY date DESC',
    admin
      ? 'SELECT id,name,email,role,state FROM app_user ORDER BY name'
      : 'SELECT id FROM app_user WHERE 0',
    admin
      ? 'SELECT id,actor_id AS actor,action,created_at AS date FROM command_log ORDER BY created_at DESC LIMIT 100'
      : 'SELECT id FROM command_log WHERE 0',
    finance || technical
      ? `SELECT id,kind,source_id AS sourceId,filename,created_at AS created FROM document WHERE ${documentKinds} ORDER BY created_at DESC`
      : 'SELECT id FROM document WHERE 0',
    finance
      ? 'SELECT rc.id,rc.rental_id AS rental,rc.sale_id AS sale,rc.from_date AS start,rc.through_date AS end,rc.partial_policy AS policy,(rc.subtotal_cents+rc.tax_cents)/100.0 AS total,rc.is_final AS final,s.state FROM rental_charge rc JOIN sale s ON s.id=rc.sale_id ORDER BY s.date DESC,rc.from_date DESC'
      : 'SELECT id FROM rental_charge WHERE 0',
    finance
      ? 'SELECT c.id,c.sale_id AS sale,c.reason,c.date,c.restore_stock AS restoreStock,u.name AS actor FROM sale_cancellation c JOIN app_user u ON u.id=c.actor_id ORDER BY c.date DESC'
      : 'SELECT id FROM sale_cancellation WHERE 0',
    finance
      ? 'SELECT id,sale_id AS sale,amount_cents/100.0 AS amount,date,method,reference FROM refund ORDER BY date DESC'
      : 'SELECT id FROM refund WHERE 0',
    finance
      ? 'SELECT c.id,c.date,c.opened_at AS opened,c.closed_at AS closed,c.opening_cents/100.0 AS opening,c.expected_cents/100.0 AS expected,c.counted_cents/100.0 AS counted,c.note,u.name AS actor,(c.opening_cents+COALESCE((SELECT SUM(amount_cents) FROM cash_entry WHERE session_id=c.id),0))/100.0 AS balance FROM cash_session c JOIN app_user u ON u.id=c.actor_id ORDER BY c.opened_at DESC'
      : 'SELECT id FROM cash_session WHERE 0',
    finance
      ? 'SELECT id,session_id AS session,amount_cents/100.0 AS amount,kind,source_id AS source,note,created_at AS created FROM cash_entry ORDER BY created_at DESC,rowid DESC'
      : 'SELECT id FROM cash_entry WHERE 0',
    finance
      ? 'SELECT t.id,t.guarantee_id AS guarantee,t.kind,t.amount_cents/100.0 AS amount,t.payment_id AS payment,t.method,t.date,t.note,u.name AS actor,p.sale_id AS sale FROM guarantee_transaction t JOIN app_user u ON u.id=t.actor_id LEFT JOIN payment p ON p.id=t.payment_id ORDER BY t.rowid DESC'
      : 'SELECT id FROM guarantee_transaction WHERE 0',
    finance
      ? 'SELECT pc.id,pc.delivery_id AS delivery,pc.sale_id AS sale,pc.reason,s.state,s.total_cents/100.0 AS total FROM penalty_charge pc JOIN sale s ON s.id=pc.sale_id ORDER BY pc.rowid DESC'
      : 'SELECT id FROM penalty_charge WHERE 0',
    purchasing ? 'SELECT id,doc,name,contact,address,email FROM supplier ORDER BY name' : 'SELECT id FROM supplier WHERE 0',
    purchasing ? "SELECT p.id,p.supplier_id AS supplierId,s.name AS supplier,p.reference,p.date,p.due_date AS due,p.state,p.note,p.cancel_reason AS cancelReason,p.subtotal_cents/100.0 AS subtotal,p.tax_cents/100.0 AS tax,p.total_cents/100.0 AS total,COALESCE((SELECT SUM(amount_cents) FROM purchase_payment WHERE purchase_id=p.id),0)/100.0 AS paid,COALESCE((SELECT SUM(total_cents) FROM purchase_return WHERE purchase_id=p.id),0)/100.0 AS returned,COALESCE((SELECT SUM(amount_cents) FROM supplier_refund WHERE purchase_id=p.id),0)/100.0 AS refunded,p.order_id AS orderId FROM purchase p JOIN supplier s ON s.id=p.supplier_id ORDER BY p.date DESC,p.rowid DESC" : 'SELECT id FROM purchase WHERE 0',
    purchasing ? 'SELECT pl.id,pl.purchase_id AS purchase,pl.product_id AS product,pl.description,pl.quantity,pl.price_cents/100.0 AS price,pl.total_cents/100.0 AS total,pl.order_line_id AS orderLine,COALESCE((SELECT SUM(quantity) FROM purchase_return_line WHERE purchase_line_id=pl.id),0) AS returned FROM purchase_line pl ORDER BY pl.rowid' : 'SELECT id FROM purchase_line WHERE 0',
    purchasing ? 'SELECT id,purchase_id AS purchase,amount_cents/100.0 AS amount,date,method,reference FROM purchase_payment ORDER BY date DESC,rowid DESC' : 'SELECT id FROM purchase_payment WHERE 0',
    'SELECT id,name,address,ubigeo FROM warehouse ORDER BY CASE WHEN id=\'main\' THEN 0 ELSE 1 END,name',
    'SELECT warehouse_id AS warehouse,product_id AS product,quantity FROM warehouse_stock ORDER BY warehouse_id,product_id',
    'SELECT t.id,t.origin_id AS origin,t.destination_id AS destination,t.product_id AS product,t.quantity,t.date,t.note,u.name AS actor FROM stock_transfer t JOIN app_user u ON u.id=t.actor_id ORDER BY t.rowid DESC',
    'SELECT id,name,first_name AS "firstName",family_name AS "familyName",doc,phone,license FROM driver ORDER BY name',
    'SELECT r.id,r.driver_id AS driver,r.date,r.vehicle,r.vehicle_id AS vehicleId,r.note,r.state,r.started_at AS started,r.closed_at AS closed FROM dispatch_route r ORDER BY r.date DESC,r.rowid DESC',
    'SELECT id,route_id AS route,delivery_id AS delivery,position FROM dispatch_stop ORDER BY route_id,position',
    'SELECT e.id,e.delivery_id AS delivery,e.receiver,e.note,e.created_at AS created,e.photo_key IS NOT NULL AS photo,e.signature_key IS NOT NULL AS signature,e.signature_method AS signatureMethod,u.name AS actor FROM delivery_evidence e JOIN app_user u ON u.id=e.actor_id ORDER BY e.created_at DESC',
    'SELECT id,plate,description,capacity,active FROM vehicle ORDER BY active DESC,plate',
    'SELECT i.id,i.route_id AS route,i.delivery_id AS delivery,i.reason,i.note,i.rescheduled_date AS rescheduled,i.created_at AS created,u.name AS actor FROM dispatch_incident i JOIN app_user u ON u.id=i.actor_id ORDER BY i.rowid DESC',
    purchasing ? "SELECT o.id,o.supplier_id AS supplierId,s.name AS supplier,o.date,o.expected_date AS expected,o.state,o.note,o.close_reason AS closeReason FROM purchase_order o JOIN supplier s ON s.id=o.supplier_id ORDER BY o.date DESC,o.rowid DESC" : 'SELECT id FROM purchase_order WHERE 0',
    purchasing ? "SELECT ol.id,ol.order_id AS \"order\",ol.product_id AS product,p.name AS description,ol.quantity,ol.price_cents/100.0 AS price,COALESCE((SELECT SUM(pl.quantity) FROM purchase_line pl JOIN purchase pu ON pu.id=pl.purchase_id WHERE pl.order_line_id=ol.id AND pu.state='Registrada'),0) AS received FROM purchase_order_line ol JOIN product p ON p.id=ol.product_id ORDER BY ol.rowid" : 'SELECT id FROM purchase_order_line WHERE 0',
    purchasing ? 'SELECT r.id,r.purchase_id AS purchase,r.date,r.reason,r.total_cents/100.0 AS total,u.name AS actor FROM purchase_return r JOIN app_user u ON u.id=r.actor_id ORDER BY r.rowid DESC' : 'SELECT id FROM purchase_return WHERE 0',
    purchasing ? 'SELECT id,purchase_id AS purchase,amount_cents/100.0 AS amount,date,method,reference FROM supplier_refund ORDER BY rowid DESC' : 'SELECT id FROM supplier_refund WHERE 0',
    'SELECT c.id,c.warehouse_id AS warehouse,c.date,c.note,c.created_at AS created,u.name AS actor FROM inventory_count c JOIN app_user u ON u.id=c.actor_id ORDER BY c.rowid DESC',
    'SELECT id,count_id AS "count",product_id AS product,expected,counted,difference FROM inventory_count_line ORDER BY rowid',
    'SELECT id,client_id AS client,label,address,contact,phone,ubigeo FROM client_address WHERE active ORDER BY rowid',
    finance ? 'SELECT id,type,series,next_number AS next,active FROM fiscal_series ORDER BY type,series' : 'SELECT id FROM fiscal_series WHERE false',
    finance
      ? "SELECT id,sale_id AS sale,type,series,number,issue_date AS date,customer_doc AS customerDoc,customer_name AS customer,total_cents/100.0 AS total,status,response->>'message' AS message,reference_id AS reference,reason_code AS reason,fiscal_annulled(company_id,id) AS annulled,payload->'lines' AS lines,updated_at AS updated FROM fiscal_document ORDER BY rowid DESC"
      : 'SELECT id FROM fiscal_document WHERE false',
    finance
      ? "SELECT id,code,reference_date AS date,cardinality(documents) AS documents,annulments,annul_reason AS annulReason,status,ticket,COALESCE(response->'response'->>'description',response->>'message') AS message FROM fiscal_summary ORDER BY rowid DESC"
      : 'SELECT id FROM fiscal_summary WHERE false',
    'SELECT id,ruc,name,mtc,active FROM carrier ORDER BY active DESC,name',
    "SELECT id,status,source_kind AS source,source_id AS sourceId,sale_id AS sale,issue_date AS date,start_date AS start,reason,reason_note AS reasonNote,modality,recipient_doc AS recipientDoc,recipient_name AS recipient,origin_address AS origin,origin_ubigeo AS originUbigeo,destination_address AS destination,destination_ubigeo AS destinationUbigeo,carrier_name AS carrier,vehicle_plate AS plate,driver_name AS driver,gross_weight_kg AS weight,packages,jsonb_array_length(lines) AS items,cancel_reason AS cancelReason,series,number,issued_on AS issuedOn,sunat_status AS sunatStatus,qr_link AS qrLink,sunat_response->'response'->>'description' AS sunatMessage FROM transport_guide ORDER BY rowid DESC LIMIT 500",
    finance
      ? "SELECT id,document_id AS document,code,reference_date AS date,reason,status,ticket,COALESCE(response->'response'->>'description',response->>'message') AS message FROM fiscal_void ORDER BY rowid DESC"
      : 'SELECT id FROM fiscal_void WHERE false',
  ];
  const r = await db.batch(queries.map((q) => db.prepare(q)));
  const company = r[0].results[0] as Record<string, unknown>;
  if (!company) throw new AppError('La empresa no está inicializada.', 503);
  return {
    revision: Number(company.revision),
    user: {
      id: actor.id,
      name: actor.name,
      email: actor.email,
      role: actor.role,
    },
    pages: [...(rolePages[actor.role] || []), 'Almacenes', 'Reparto', ...(finance ? ['Caja'] : []), ...(purchasing ? ['Compras'] : []), ...(process.env.NEXT_PUBLIC_VEGA_LOCAL === '1' ? ['Mi acceso'] : [])],
    actions: Object.keys(permissions).filter(
      (action) =>
        actor.role === 'Administrador' ||
        permissions[action].includes(actor.role),
    ),
    bottles: r[1].results,
    clients: r[2].results,
    rentals: r[3].results,
    sales: r[4].results,
    quotes: r[5].results,
    ops: {
      company,
      products: r[6].results,
      movements: r[7].results,
      payments: r[8].results,
      guarantees: r[9].results,
      orders: r[10].results,
      deliveries: r[11].results,
      history: r[12].results,
      users: r[13].results,
    },
    audit: r[14].results,
    documents: r[15].results,
    rentalCharges: r[16].results,
    cancellations: r[17].results,
    refunds: r[18].results,
    cashSessions: r[19].results,
    cashEntries: r[20].results,
    guaranteeTransactions: r[21].results,
    penaltyCharges: r[22].results,
    suppliers: r[23].results,
    purchases: r[24].results,
    purchaseLines: r[25].results,
    purchasePayments: r[26].results,
    warehouses: r[27].results,
    warehouseStock: r[28].results,
    transfers: r[29].results,
    drivers: r[30].results,
    routes: r[31].results,
    routeStops: r[32].results,
    evidence: r[33].results,
    vehicles: r[34].results,
    incidents: r[35].results,
    purchaseOrders: r[36].results,
    purchaseOrderLines: r[37].results,
    purchaseReturns: r[38].results,
    supplierRefunds: r[39].results,
    inventoryCounts: r[40].results,
    inventoryCountLines: r[41].results,
    clientAddresses: r[42].results,
    fiscalSeries: r[43].results,
    fiscalDocuments: r[44].results,
    fiscalSummaries: r[45].results,
    carriers: r[46].results,
    transportGuides: r[47].results,
    fiscalVoids: r[48].results,
    // Which channels can send documents: mail is configured on the server, WhatsApp per company.
    delivery: { email: mailConfigured(), whatsapp: finance && Boolean(await db.prepare('SELECT 1 AS ok FROM messaging_settings').first()) },
    // Shown in the interface only: issuing requires an ApiFact issuer linked to this company.
    apiFactReady: Boolean(process.env.APIFACT_BASE_URL && process.env.APIFACT_ENCRYPTION_KEY),
  };
}
