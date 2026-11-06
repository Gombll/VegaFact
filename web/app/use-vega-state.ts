'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Operations,
  Bottle,
  Client,
  Rental,
  Sale,
} from '@/lib/operations';
export type Snapshot = {
  evidence: { id: string; delivery: string; receiver: string; note: string; created: string; actor: string; photo: number; signature: number; signatureMethod: string }[];
  drivers: { id: string; name: string; firstName: string; familyName: string; doc: string; phone: string; license: string }[];
  vehicles: { id: string; plate: string; description: string; capacity: number; active: boolean }[];
  incidents: { id: string; route: string; delivery: string; reason: string; note: string; rescheduled: string; created: string; actor: string }[];
  routes: { id: string; driver: string; date: string; vehicle: string; vehicleId: string | null; note: string; state: string; started: string | null; closed: string | null }[];
  routeStops: { id: string; route: string; delivery: string; position: number }[];
  warehouses: { id: string; name: string; address: string; ubigeo: string }[];
  warehouseStock: { warehouse: string; product: string; quantity: number }[];
  transfers: { id: string; origin: string; destination: string; product: string; quantity: number; date: string; note: string; actor: string }[];
  suppliers: { id: string; doc: string; name: string; contact: string; address: string; email: string }[];
  purchases: { id: string; supplierId: string; supplier: string; reference: string; date: string; due: string; state: string; note: string; cancelReason: string | null; subtotal: number; tax: number; total: number; paid: number; returned: number; refunded: number; orderId: string | null }[];
  purchaseLines: { id: string; purchase: string; product: string; description: string; quantity: number; price: number; total: number; orderLine: string | null; returned: number }[];
  purchaseOrders: { id: string; supplierId: string; supplier: string; date: string; expected: string; state: string; note: string; closeReason: string }[];
  purchaseOrderLines: { id: string; order: string; product: string; description: string; quantity: number; price: number; received: number }[];
  purchaseReturns: { id: string; purchase: string; date: string; reason: string; total: number; actor: string }[];
  supplierRefunds: { id: string; purchase: string; amount: number; date: string; method: string; reference: string }[];
  inventoryCounts: { id: string; warehouse: string; date: string; note: string; created: string; actor: string }[];
  inventoryCountLines: { id: string; count: string; product: string; expected: number; counted: number; difference: number }[];
  clientAddresses: { id: string; client: string; label: string; address: string; contact: string; phone: string; ubigeo: string }[];
  carriers: { id: string; ruc: string; name: string; mtc: string; active: boolean }[];
  transportGuides: { id: string; status: string; source: string; sourceId: string | null; sale: string | null; date: string; start: string; reason: string; reasonNote: string; modality: string; recipientDoc: string; recipient: string; origin: string; originUbigeo: string; destination: string; destinationUbigeo: string; carrier: string; plate: string; driver: string; weight: number; packages: number; items: number; cancelReason: string | null;
    series: string | null; number: number | null; issuedOn: string | null; sunatStatus: string | null; qrLink: string | null; sunatMessage: string | null }[];
  fiscalSeries: { id: string; type: string; series: string; next: number; active: boolean }[];
  fiscalDocuments: { id: string; sale: string; type: string; series: string; number: number; date: string; customerDoc: string; customer: string; total: number; status: string; message: string | null; reference: string | null; reason: string | null; annulled: boolean;
    lines: { sku: string; description: string; unitCode: string; quantity: string; unitValue: string; discount?: string; taxCategory: string }[] | null; updated: string }[];
  fiscalSummaries: { id: string; code: string; date: string; documents: number; annulments: string[]; annulReason: string | null; status: string; ticket: string | null; message: string | null }[];
  fiscalVoids: { id: string; document: string; code: string; date: string; reason: string; status: string; ticket: string | null; message: string | null }[];
  apiFactReady: boolean;
  /** Channels that can send documents: e-mail (server SMTP) and the company's WhatsApp Business number. */
  delivery: { email: boolean; whatsapp: boolean };
  purchasePayments: { id: string; purchase: string; amount: number; date: string; method: string; reference: string }[];
  guaranteeTransactions: {
    id: string;
    guarantee: string;
    kind: string;
    amount: number;
    payment: string | null;
    method: string;
    date: string;
    note: string;
    actor: string;
    sale: string | null;
  }[];
  penaltyCharges: {
    id: string;
    delivery: string;
    sale: string;
    reason: string;
    state: string;
    total: number;
  }[];
  cashSessions: {
    id: string;
    date: string;
    opened: string;
    closed: string | null;
    opening: number;
    expected: number | null;
    counted: number | null;
    balance: number;
    note: string;
    actor: string;
  }[];
  cashEntries: {
    id: string;
    session: string;
    amount: number;
    kind: string;
    source: string;
    note: string;
    created: string;
  }[];
  cancellations: {
    id: string;
    sale: string;
    reason: string;
    date: string;
    restoreStock: number;
    actor: string;
  }[];
  refunds: {
    id: string;
    sale: string;
    amount: number;
    date: string;
    method: string;
    reference: string;
  }[];
  rentalCharges: {
    id: string;
    rental: string;
    sale: string;
    start: string;
    end: string;
    policy: string;
    total: number;
    final: number;
    state: string;
  }[];
  documents: {
    id: string;
    kind: string;
    sourceId: string;
    filename: string;
    created: string;
  }[];
  revision: number;
  user: { id: string; name: string; email: string; role: string };
  pages: string[];
  actions: string[];
  bottles: Bottle[];
  clients: Client[];
  rentals: Rental[];
  sales: Sale[];
  quotes: Sale[];
  ops: Operations;
  audit: { id: string; actor: string; action: string; date: string }[];
};
/** The record a command created, so the screen can open its document right away. */
export type Created = { kind: 'sale' | 'quote'; id: string };
export type Command = (
  action: string,
  data: Record<string, unknown>,
) => Promise<Created | null>;
const empty: Snapshot = {
  evidence: [],
  drivers: [], routes: [], routeStops: [], vehicles: [], incidents: [],
  warehouses: [], warehouseStock: [], transfers: [],
  suppliers: [], purchases: [], purchaseLines: [], purchasePayments: [], purchaseOrders: [], purchaseOrderLines: [], purchaseReturns: [], supplierRefunds: [], inventoryCounts: [], inventoryCountLines: [], clientAddresses: [], fiscalSeries: [], fiscalDocuments: [], fiscalSummaries: [], fiscalVoids: [], carriers: [], transportGuides: [], apiFactReady: false, delivery: { email: false, whatsapp: false },
  guaranteeTransactions: [],
  penaltyCharges: [],
  cashSessions: [],
  cashEntries: [],
  cancellations: [],
  refunds: [],
  rentalCharges: [],
  documents: [],
  revision: 0,
  user: { id: '', name: '', email: '', role: '' },
  pages: [],
  actions: [],
  bottles: [],
  clients: [],
  rentals: [],
  sales: [],
  quotes: [],
  audit: [],
  ops: {
    products: [],
    movements: [],
    payments: [],
    guarantees: [],
    orders: [],
    deliveries: [],
    history: [],
    users: [],
    company: {
      name: 'VegaFact',
      ruc: '',
      address: '',
      warehouse: 'Almacén principal',
      currency: 'PEN',
      series: 'F001',
      tax: 18,
    },
  },
};
export function useVegaState() {
  const [state, setState] = useState<Snapshot>(empty),
    [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(''),
    [status, setStatus] = useState(0);
  const current = useRef(state),
    inFlight = useRef(false),
    uncertain = useRef<{
      id: string;
      action: string;
      data: Record<string, unknown>;
      revision: number;
    } | null>(null);
  useEffect(() => {
    current.current = state;
  }, [state]);
  // Only the first load shows the loading screen; later reloads refresh in place so open panels
  // and half-filled forms survive (the loading screen unmounts the whole workspace).
  const loaded = useRef(false);
  const reload = useCallback(async () => {
    if (!loaded.current) setLoading(true);
    try {
      const response = await fetch('/api/state', { cache: 'no-store' });
      const body = (await response.json()) as Snapshot & { error?: string };
      if (!response.ok) {
        setStatus(response.status);
        throw new Error(body.error || 'No se pudo cargar.');
      }
      setState(body);
      setStatus(0);
      setError('');
      loaded.current = true;
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No se pudo conectar al servidor.',
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void Promise.resolve().then(reload);
  }, [reload]);
  const command: Command = async (action, data) => {
    if (inFlight.current)
      throw new Error('Espera a que termine la operación en curso.');
    if (
      uncertain.current &&
      (uncertain.current.action !== action ||
        JSON.stringify(uncertain.current.data) !== JSON.stringify(data))
    )
      throw new Error(
        'La última operación no fue confirmada. Reintenta el mismo formulario antes de iniciar otra.',
      );
    const request = uncertain.current ?? {
      id: crypto.randomUUID(),
      action,
      data,
      revision: current.current.revision,
    };
    uncertain.current = request;
    inFlight.current = true;
    setSaving(true);
    try {
      let response: Response;
      try {
        response = await fetch('/api/commands', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
        });
      } catch {
        response = await fetch('/api/commands', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
        });
      }
      const body = (await response.json()) as Snapshot & { error?: string; created?: Created | null };
      if (!response.ok) {
        if (response.status < 500) uncertain.current = null;
        if (response.status === 409) await reload();
        throw new Error(body.error || 'No se pudo guardar.');
      }
      uncertain.current = null;
      const { created = null, ...snapshot } = body;
      setState(snapshot as Snapshot);
      setError('');
      return created;
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };
  return { state, loading, saving, error, status, reload, command };
}
