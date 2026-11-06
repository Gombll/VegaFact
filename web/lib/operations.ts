export type Bottle = {
  id: string;
  gas: string;
  symbol: string;
  capacity: string;
  state: string;
  location: string;
  date: string;
  serial?: string | null;
  brand?: string;
  owner?: string;
  manufactured?: string;
  lastTest?: string;
  nextInspection?: string;
  /** Full cylinder, kg. */
  grossWeight?: number | null;
};
export type Client = {
  id?: string;
  name: string;
  doc: string;
  contact: string;
  debt: number;
  address?: string;
  email?: string;
  /** Mobile in international digits (51987654321), for WhatsApp. */
  phone?: string;
  credit?: number;
  ubigeo?: string;
};
export type Rental = {
  id: string;
  client: string;
  clientId?: string;
  bottle: string;
  end: string;
  state: string;
  start?: string;
  rate?: number;
  guarantee?: number;
  period?: string;
  address?: string;
  conditions?: string;
};
export type Sale = {
  saleId?: string | null;
  clientId?: string;
  id: string;
  client: string;
  concept: string;
  total: number;
  state: string;
  date?: string;
  subtotal?: number;
  tax?: number;
  electronic?: string;
};
export type Product = {
  gas?: string | null;
  unitWeight?: number | null;
  taxCategory?: string;
  id: string;
  name: string;
  unit: string;
  stock: number;
  minimum: number;
  price: number;
  kind: string;
};
export type Movement = {
  id: string;
  date: string;
  item: string;
  type: string;
  quantity: number;
  balance: number;
  reference: string;
};
export type Payment = {
  id: string;
  date: string;
  sale: string;
  client: string;
  amount: number;
  method: string;
  reference: string;
};
export type Guarantee = {
  clientId?: string;
  remaining?: number;
  method?: string;
  id: string;
  rental: string;
  client: string;
  amount: number;
  state: string;
  date: string;
};
export type Order = {
  id: string;
  bottle: string;
  type: string;
  technician: string;
  date: string;
  state: string;
  result: string;
  cost: number;
  nextDate: string;
  checks?: { item: string; result: string }[];
  testPressure?: number | null;
  permanentExpansion?: number | null;
  disposition?: string;
  completedDate?: string;
};
export type Delivery = {
  id: string;
  rental: string;
  bottle: string;
  client: string;
  address: string;
  responsible: string;
  date: string;
  state: string;
  condition: string;
  residual: number;
  penalty: number;
};
export type History = {
  id: string;
  bottle: string;
  date: string;
  action: string;
  location: string;
  note: string;
};
export type User = {
  id: string;
  name: string;
  email: string;
  role: string;
  state: string;
};
export type Operations = {
  products: Product[];
  movements: Movement[];
  payments: Payment[];
  guarantees: Guarantee[];
  orders: Order[];
  deliveries: Delivery[];
  history: History[];
  users: User[];
  company: {
    name: string;
    ruc: string;
    address: string;
    warehouse: string;
    currency: string;
    series: string;
    tax: number;
    contract_terms?: string;
    /** Printed-document branding (absent in older states). */
    brand_color?: string;
    phone?: string;
    email?: string;
    website?: string;
    bank_accounts?: string;
    quote_validity_days?: number;
    quote_terms?: string;
    document_note?: string;
    logo_key?: string | null;
  };
};
export const operationSeed: Operations = {
  products: [
    {
      id: 'GAS-OX',
      name: 'Oxígeno industrial',
      unit: 'm³',
      stock: 120,
      minimum: 40,
      price: 18,
      kind: 'Gas',
    },
    {
      id: 'GAS-AR',
      name: 'Argón',
      unit: 'm³',
      stock: 80,
      minimum: 20,
      price: 45,
      kind: 'Gas',
    },
    {
      id: 'GAS-NI',
      name: 'Nitrógeno',
      unit: 'm³',
      stock: 64,
      minimum: 20,
      price: 22,
      kind: 'Gas',
    },
    {
      id: 'GAS-CO',
      name: 'Dióxido de carbono',
      unit: 'kg',
      stock: 25,
      minimum: 30,
      price: 11.8,
      kind: 'Gas',
    },
    {
      id: 'SER-AL',
      name: 'Alquiler de botella',
      unit: 'mes',
      stock: 0,
      minimum: 0,
      price: 180,
      kind: 'Servicio',
    },
  ],
  movements: [],
  payments: [
    {
      id: 'PAG-001',
      date: '2026-09-06',
      sale: 'F001-000183',
      client: 'Restaurante La Estación',
      amount: 295,
      method: 'Transferencia',
      reference: 'Pago inicial de ejemplo',
    },
  ],
  guarantees: [],
  orders: [],
  deliveries: [],
  history: [],
  users: [
    {
      id: 'USR-001',
      name: 'Administrador de ejemplo',
      email: 'admin@vega.example',
      role: 'Administrador',
      state: 'Activo',
    },
  ],
  company: {
    name: 'Vega Gases',
    ruc: '',
    address: '',
    warehouse: 'Almacén principal',
    currency: 'PEN',
    series: 'F001',
    tax: 18,
  },
};
export function balance(sale: Sale, payments: Payment[]) {
  if (sale.state === 'Anulado') return 0;
  return Math.max(
    0,
    Math.round(
      (sale.total -
        payments
          .filter((p) => p.sale === sale.id)
          .reduce((sum, p) => sum + p.amount, 0)) *
        100,
    ) / 100,
  );
}
export function assertAmount(value: number, maximum = Number.MAX_SAFE_INTEGER) {
  if (!Number.isFinite(value) || value <= 0 || value > maximum)
    throw new Error(
      `El importe debe ser mayor que cero y no superar ${maximum.toFixed(2)}.`,
    );
}
export function applyMovement(
  product: Product,
  type: string,
  quantity: number,
) {
  assertAmount(quantity);
  if (product.kind === 'Servicio')
    throw new Error('Los servicios no tienen existencias físicas.');
  if (
    !['Entrada', 'Salida', 'Ajuste positivo', 'Ajuste negativo'].includes(type)
  )
    throw new Error('Tipo de movimiento no válido.');
  const next =
    product.stock +
    (['Entrada', 'Ajuste positivo'].includes(type) ? quantity : -quantity);
  if (next < 0) throw new Error('El movimiento dejaría existencias negativas.');
  return Math.round(next * 1000) / 1000;
}
export function validatePayment(
  sale: Sale,
  payments: Payment[],
  amount: number,
) {
  const remaining = balance(sale, payments);
  if (remaining === 0) throw new Error('El comprobante ya está pagado.');
  assertAmount(amount, remaining);
  return Math.round((remaining - amount) * 100) / 100;
}
export function validateRental(
  bottle: Bottle | undefined,
  start: string,
  end: string,
) {
  if (!bottle || bottle.state !== 'Disponible')
    throw new Error('La botella no está disponible.');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(start) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(end) ||
    end < start
  )
    throw new Error('Las fechas del alquiler no son válidas.');
  if (bottle.date < end)
    throw new Error(
      'La inspección de la botella vence antes de finalizar el alquiler.',
    );
}
export function technicalState(type: string, result: string) {
  if (!['Aprobado', 'Rechazado'].includes(result))
    throw new Error('Resultado técnico no válido.');
  return result === 'Rechazado'
    ? 'Dañada'
    : type === 'Recarga'
      ? 'Disponible'
      : 'Vacía';
}
export function safeCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return '';
  const escape = (value: unknown) => {
    const text =
      value == null
        ? ''
        : typeof value === 'object'
          ? JSON.stringify(value)
          : typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint'
            ? String(value) : '';
    return (
      '"' +
      (/^[=+@\-\t\r]/.test(text) ? "'" : '') +
      text.replaceAll('"', '""') +
      '"'
    );
  };
  const keys = Object.keys(rows[0]);
  return (
    '\ufeff' +
    [
      keys.map(escape).join(';'),
      ...rows.map((r) => keys.map((k) => escape(r[k])).join(';')),
    ].join('\r\n')
  );
}
