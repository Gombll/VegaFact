'use client';
import { useState } from 'react';
import { salesSummary, limaDate } from '@/lib/dashboard';
import { DocumentActions } from './document-actions';
import { BillingEditor } from './billing-editor';
import { RentalCharges } from './rental-charges';
import { Cancellations } from './cancellations';
import { CashRegister } from './cash-register';
import { GuaranteeSettlement } from './guarantee-settlement';
import { LocalLogin } from './local-login';
import { ThemeToggle } from './theme-control';
import { VegaBrand } from './vega-brand';
import { CompanySwitcher } from './company-switcher';
import { LocalPasswords } from './local-passwords';
import { Purchases } from './purchases';
import { Warehouses } from './warehouses';
import { Dispatch } from './dispatch';
import { DeliveryEvidence } from './delivery-evidence';
import { Checkbox } from '@/components/ui/checkbox';
import { useVegaState } from './use-vega-state';
import { ExtendedViews } from './extended-views';
import { balance, safeCsv } from '@/lib/operations';
import type { Bottle } from '@/lib/operations';
import { validRuc } from '@/lib/company';
import { useInventoryTool } from './model-tools';
import {
  Wind,
  LayoutDashboard,
  Users,
  Receipt,
  KeyRound,
  Cylinder,
  Boxes,
  Truck,
  Wrench,
  Wallet,
  BarChart3,
  Settings,
  Plus,
  ArrowUpRight,
  ChevronRight,
  Search,
  Bell,
  LogOut,
  Clock,
  Download,
} from 'lucide-react';
import {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
const nav = [
  [
    'PRINCIPAL',
    [
      ['Resumen', LayoutDashboard],
      ['Clientes', Users],
      ['Ventas', Receipt],
      ['Cotizaciones', Receipt],
    ],
  ],
  [
    'OPERACIÓN',
    [
      ['Alquileres', KeyRound],
      ['Botellas', Cylinder],
      ['Inventario', Boxes],
      ['Almacenes', Boxes],
      ['Entregas', Truck],
      ['Reparto', Truck],
      ['Devoluciones', Truck],
      ['Mantenimiento', Wrench],
    ],
  ],
  [
    'ADMINISTRACIÓN',
    [
        ['Cobros', Wallet],
        ['Caja', Wallet],
        ['Compras', Receipt],
      ['Reportes', BarChart3],
        ['Configuración', Settings],
        ['Mi acceso', Users],
    ],
  ],
] as const;
const cash = (n: number) =>
  new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(
    n,
  );
function Badge({ s }: { s: string }) {
  return (
    <span
      className={
        'status ' +
        (/Vencido|Pendiente|mantenimiento/.test(s)
          ? 'amber'
          : /Disponible|Pagado|Devuelto/.test(s)
            ? 'green'
            : 'blue')
      }
    >
      <i />
      {s}
    </span>
  );
}
function Data({ heads, rows }: { heads: string[]; rows: React.ReactNode[][] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {heads.map((h, i) => (
            <TableHead key={i}>{h}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length ? (
          rows.map((r, i) => (
            <TableRow key={i}>
              {r.map((c, j) => (
                <TableCell key={j}>{c}</TableCell>
              ))}
            </TableRow>
          ))
        ) : (
          <TableRow>
            <TableCell colSpan={heads.length}>
              <div className="empty">
                No hay resultados. Prueba otra búsqueda.
              </div>
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}
export default function Home() {
  const localMode = process.env.NEXT_PUBLIC_VEGA_LOCAL === '1';
  const { state, loading, saving, error, status, reload, command } =
    useVegaState();
  const { ops, bottles, clients, rentals, sales, quotes } = state;
  const [page, P] = useState('Resumen'),
    [query, Q] = useState(''),
    [filter, F] = useState('Todos'),
    [form, Form] = useState(''),
    [notice, N] = useState(''),
    [detail, D] = useState<Bottle | null>(null),
    [target, setTarget] = useState('');
  const [clientRuc, setClientRuc] = useState(''),
    [rucLookup, setRucLookup] = useState(''),
    [rucBusy, setRucBusy] = useState(false);
  const summary = salesSummary(sales);
  const can = (action: string) => state.actions.includes(action);
  const logout = async () => {
    if (localMode) {
      try {
        const response = await fetch('/api/local-auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'logout' }) });
        if (!response.ok) throw new Error();
        window.location.assign('/');
      } catch { N('No se pudo cerrar la sesión. Reintenta.'); }
    } else window.location.href = '/signout-with-chatgpt?return_to=/';
  };
  const editingClient = clients.find((c) => (c.id || c.doc) === target);
  const renewing = rentals.find((r) => r.id === target);
  useInventoryTool(bottles);
  const go = (s: string) => {
      P(s);
      Q('');
      F('Todos');
      Form('');
      setTarget('');
      N('');
    },
    find = (v: unknown[]) =>
      v.join(' ').toLowerCase().includes(query.toLowerCase());
  const available = bottles.filter((b) => b.state === 'Disponible'),
    pending = sales.reduce((n, s) => n + balance(s, ops.payments), 0);
  const exportCSV = () => {
    const rows =
      page === 'Botellas'
        ? bottles
        : page === 'Clientes'
          ? clients
          : page === 'Alquileres' || page === 'Devoluciones'
            ? rentals
            : page === 'Cotizaciones'
              ? quotes
              : sales;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([safeCsv(rows)], { type: 'text/csv;charset=utf-8' }),
    );
    a.download = 'vegafact-' + page + '.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const save = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const payload: Record<string, unknown> = Object.fromEntries(d.entries());
    if (target) payload.target = target;
    if (form === 'Alquiler') payload.bottles = d.getAll('bottle');
    if (typeof payload.items === 'string')
      payload.items = JSON.parse(payload.items);
    try {
      await command(form, payload);
      Form('');
      N('Registro guardado en la base de datos.');
    } catch (e) {
      N(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
  };
  const action =
    page === 'Clientes'
      ? 'Cliente'
      : page === 'Botellas'
        ? 'Botella'
        : page === 'Alquileres'
          ? 'Alquiler'
          : page === 'Cotizaciones'
            ? 'Cotización'
            : 'Venta';
  const field = (name: string, label: string, type = 'text', extra = {}) => (
    <label>
      {label}
      <Input name={name} type={type} required {...extra} />
    </label>
  );
  const lookupClientRuc = async (event: React.MouseEvent<HTMLButtonElement>) => {
    const ownerForm = event.currentTarget.form;
    const nameField = ownerForm?.elements.namedItem('name') as HTMLInputElement | null;
    const addressField = ownerForm?.elements.namedItem('address') as HTMLInputElement | null;
    if (!validRuc(clientRuc)) {
      setRucLookup('Ingresa un RUC válido de 11 dígitos. También puedes completar los datos manualmente.');
      return;
    }
    setRucBusy(true);
    setRucLookup('Consultando ApiFact…');
    try {
      const response = await fetch(`/api/clients/ruc/${clientRuc}`, { cache: 'no-store' });
      const result = await response.json() as { error?: string; name?: string | null; address?: string | null; stale?: boolean; period?: string | null };
      if (!response.ok) throw new Error(result.error || 'No se pudo consultar ApiFact. Puedes completar los datos manualmente.');
      if (result.name) nameField!.value = result.name;
      if (result.address) addressField!.value = result.address;
      const missing = !result.name || !result.address;
      const age = result.period ? ` Padrón ${result.period}.` : '';
      setRucLookup(`${missing ? 'Consulta realizada; faltan datos en el padrón.' : 'Datos completados desde el padrón.'}${result.stale ? ' El padrón puede estar desactualizado.' : ''}${age} Revisa y edita los campos antes de guardar.`);
    } catch (error) {
      setRucLookup(error instanceof Error ? `${error.message} El registro manual sigue disponible.` : 'No se pudo consultar ApiFact. Puedes ingresar los datos manualmente.');
    } finally {
      setRucBusy(false);
    }
  };
  if (loading)
    return (
      <main className="loading-screen" aria-busy="true">
        <Wind size={32} />
        <h1>Conectando con VegaFact</h1>
        <output>Cargando la información guardada…</output>
      </main>
    );
  if (error && status === 401 && localMode) return <LocalLogin reload={reload} />;
  if (error)
    return (
      <main className="loading-screen">
        <Wind size={32} />
        <h1>
          {status === 401
            ? 'Inicia sesión'
            : status === 403
              ? 'Acceso restringido'
              : 'No se pudo conectar'}
        </h1>
        <p role="alert">{error}</p>
        {status === 401 ? (
          // Auth belongs to the Sites dispatcher and requires a full top-level navigation.
          // oxlint-disable-next-line next/no-html-link-for-pages
          <a
            className="signin-link"
            href="/signin-with-chatgpt?return_to=/"
            target="_top"
          >
            {localMode ? 'Entrar en este equipo' : 'Continuar con ChatGPT'}
          </a>
        ) : (
          <Button onClick={() => void reload()}>Reintentar conexión</Button>
        )}
        {localMode && (
          <p>
            Acceso local de este equipo. Los registros y PDF se guardan en esta
            PC.
          </p>
        )}
      </main>
    );
  return (
    <SidebarProvider>
      <a className="skip-link" href="#main-content">Ir al contenido</a>
      <Sidebar className="vega-sidebar">
        <SidebarHeader>
          <div className="sidebar-brand-row">
            <VegaBrand />
            <ThemeToggle className="sidebar-theme-toggle" />
          </div>
          <CompanySwitcher name={ops.company.name} warehouse={ops.company.warehouse} />
        </SidebarHeader>
        <SidebarContent>
          {nav.map(([group, items]) => (
            <SidebarGroup key={group}>
              <SidebarGroupLabel>{group}</SidebarGroupLabel>
              <SidebarMenu>
                {items
                  .filter(([name]) => state.pages.includes(name))
                  .map(([name, Icon]) => (
                    <SidebarMenuItem key={name}>
                      <SidebarMenuButton
                        isActive={page === name}
                        aria-current={page === name ? 'page' : undefined}
                        onClick={() => go(name)}
                      >
                        <Icon />
                        <span>
                          {name === 'Ventas'
                            ? 'Ventas y comprobantes'
                            : name === 'Cobros'
                              ? 'Cobros y garantías'
                              : name}
                        </span>
                        {name === 'Alquileres' && (
                          <span className="nav-count">
                            {
                              rentals.filter((r) => r.state !== 'Devuelto')
                                .length
                            }
                          </span>
                        )}
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
              </SidebarMenu>
            </SidebarGroup>
          ))}
        </SidebarContent>
        <SidebarFooter>
          <div className="sidebar-help">
            <i className="live-dot" /> Base de datos conectada
            <small>Cambios guardados en el servidor</small>
          </div>
          <button
            className="profile"
            aria-label={`Cerrar sesión de ${state.user.name}`}
            onClick={() => {
              void logout();
            }}
          >
            <span className="avatar">AV</span>
            <span>
              <strong>{state.user.name}</strong>
              <small>{state.user.role}</small>
            </span>
            <LogOut size={16} />
          </button>
        </SidebarFooter>
      </Sidebar>
      <div className="app-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <SidebarTrigger aria-label="Abrir o cerrar navegación" />
            <span>Mi empresa</span>
            <ChevronRight size={14} />
            <strong>{page}</strong>
          </div>
          <div className="top-right">
            <span className="demo-tag">
              {saving ? 'Guardando…' : 'Conectado'}
            </span>
            <button
              aria-label="Ver alertas"
              onClick={() => go('Mantenimiento')}
            >
              <Bell size={19} />
            </button>
            <span className="avatar small">AV</span>
          </div>
        </header>
        <main className="main" id="main-content" tabIndex={-1}>
          <div className="page-heading">
            <div>
              <h1>
                {page === 'Resumen'
                  ? 'Tu operación, de un vistazo'
                  : page === 'Cobros'
                    ? 'Cobros y garantías'
                    : page === 'Ventas'
                      ? 'Ventas y comprobantes'
                      : page}
              </h1>
              <p>
                {page === 'Resumen'
                  ? 'Operación actual · Datos guardados en tu empresa'
                  : page === 'Botellas'
                    ? 'Cada cilindro con identidad, ubicación e historial propios.'
                    : page === 'Alquileres'
                      ? 'Controla entregas, vencimientos y el retorno de cada botella.'
                      : 'Gestiona tu operación · Almacén principal'}
              </p>
            </div>
            <div className="heading-actions">
              {[
                'Resumen',
                'Clientes',
                'Botellas',
                'Alquileres',
                'Ventas',
                'Cotizaciones',
              ].includes(page) && (
                <Button
                  variant="outline"
                  onClick={() =>
                    page === 'Resumen'
                      ? go(
                          state.pages.includes('Reportes')
                            ? 'Reportes'
                            : 'Botellas',
                        )
                      : exportCSV()
                  }
                >
                  {page === 'Resumen' ? (
                    <BarChart3 size={16} />
                  ) : (
                    <Download size={16} />
                  )}{' '}
                  {page === 'Resumen'
                    ? state.pages.includes('Reportes')
                      ? 'Ver reportes'
                      : 'Ver botellas'
                    : 'Exportar CSV'}
                </Button>
              )}
              {[
                'Resumen',
                'Clientes',
                'Botellas',
                'Alquileres',
                'Ventas',
                'Cotizaciones',
              ].includes(page) && (
                <Button
                  disabled={!can(action) || saving}
                  onClick={() => {
                    setTarget('');
                    if (action === 'Cliente') { setClientRuc(''); setRucLookup(''); }
                    Form(action);
                  }}
                >
                  <Plus size={17} />
                  {action === 'Cliente' || action === 'Alquiler'
                    ? 'Nuevo'
                    : 'Nueva'}{' '}
                  {action.toLowerCase()}
                </Button>
              )}
            </div>
          </div>
          {notice && (
            <output className="notice">
              {notice}
              <button aria-label="Cerrar aviso" onClick={() => N('')}>
                ×
              </button>
            </output>
          )}
          {form ? (
            <section className="panel form-panel">
              <h2>
                {form === 'Renovar'
                  ? 'Renovar alquiler'
                  : (target ? 'Editar ' : 'Registrar ') + form.toLowerCase()}
              </h2>
              <p>Completa los datos para guardar el registro.</p>
              <form className="record-form" onSubmit={save}>
                {form === 'Convertir cotización' ? (
                  <>
                    <p className="info-note">
                      {target} ·{' '}
                      {cash(quotes.find((q) => q.id === target)?.total || 0)}.
                      Se conservarán las partidas y los importes; la venta
                      descontará el stock disponible.
                    </p>
                    <label>
                      Condición de pago
                      <select name="condition">
                        <option>Crédito</option>
                        <option>Contado</option>
                      </select>
                    </label>
                    <label>
                      Medio de pago (si es al contado)
                      <select name="method">
                        <option>Efectivo</option>
                        <option>Transferencia</option>
                        <option>Tarjeta</option>
                        <option>Yape / Plin</option>
                      </select>
                    </label>
                  </>
                ) : form === 'Renovar' ? (
                  <>
                    <p className="info-note">
                      {renewing?.id} · {renewing?.client} · {renewing?.bottle}.
                      Devolución actual: {renewing?.end}. La renovación se
                      aplica a esta botella.
                    </p>
                    {field('date', 'Nueva devolución prevista', 'date', {
                      min: renewing?.end,
                      max: bottles.find((b) => b.id === renewing?.bottle)?.date,
                    })}
                  </>
                ) : form === 'Cliente' ? (
                  <>
                    {field('name', 'Razón social o nombre', 'text', {
                      defaultValue: editingClient?.name,
                    })}
                    <label htmlFor="client-document">
                      RUC o DNI
                      <Input
                        id="client-document"
                        name="doc"
                        type="text"
                        required
                        pattern="[0-9]{8}|[0-9]{11}"
                        value={target ? editingClient?.doc || '' : clientRuc}
                        readOnly={!!target}
                        onChange={(event) => setClientRuc(event.currentTarget.value.replace(/\D/g, '').slice(0, 11))}
                        inputMode="numeric"
                        autoComplete="off"
                      />
                    </label>
                    {!target && validRuc(clientRuc) && (
                      <div className="client-ruc-lookup">
                        <Button type="button" variant="outline" size="sm" onClick={lookupClientRuc} disabled={rucBusy}>
                          {rucBusy ? 'Consultando…' : 'Completar con ApiFact'}
                        </Button>
                        <span>Consulta del padrón RUC. Puedes editar los datos o ingresarlos manualmente.</span>
                        {rucLookup && <output aria-live="polite">{rucLookup}</output>}
                      </div>
                    )}
                    {field('contact', 'Contacto', 'text', {
                      defaultValue: editingClient?.contact,
                      required: false,
                    })}
                    {field('address', 'Dirección fiscal / entrega', 'text', {
                      defaultValue: editingClient?.address,
                      required: false,
                    })}
                    {field('email', 'Correo electrónico', 'email', {
                      defaultValue: editingClient?.email,
                      required: false,
                    })}
                    {field('credit', 'Límite de crédito (S/)', 'number', {
                      min: '0',
                      step: '0.01',
                      defaultValue: editingClient?.credit ?? '0',
                    })}
                  </>
                ) : form === 'Botella' ? (
                  <>
                    {field('code', 'Código único')}
                    <label>
                      Gas
                      <select name="gas">
                        <option>Oxígeno</option>
                        <option>Argón</option>
                        <option>Nitrógeno</option>
                        <option>Dióxido de carbono</option>
                        <option>Acetileno</option>
                      </select>
                    </label>
                    {field('capacity', 'Capacidad (ej. 10 m³)')}
                    <label>
                      Estado inicial
                      <select name="state">
                        <option>Vacía</option>
                        <option>Disponible</option>
                      </select>
                    </label>
                    {field('serial', 'Número de serie', 'text', {
                      required: false,
                    })}
                    {field('brand', 'Marca / fabricante', 'text', {
                      required: false,
                    })}
                    <label>
                      Propietario
                      <select name="owner">
                        <option>Empresa</option>
                        <option>Cliente</option>
                        <option>Tercero</option>
                      </select>
                    </label>
                    {field('date', 'Próxima prueba hidrostática', 'date')}
                  </>
                ) : (
                  <>
                    <label>
                      Cliente
                      <select name="client">
                        {clients.map((c) => (
                          <option key={c.doc} value={c.doc}>
                            {c.name} · {c.doc}
                          </option>
                        ))}
                      </select>
                    </label>
                    {form === 'Alquiler' ? (
                      <>
                        <fieldset className="bottle-picker">
                          <legend>Botellas disponibles</legend>
                          {available.length ? (
                            available.map((b) => (
                              <label key={b.id}>
                                <Checkbox name="bottle" value={b.id} />
                                {b.id} · {b.gas} · {b.capacity}
                              </label>
                            ))
                          ) : (
                            <p>
                              No hay botellas disponibles. Registra una botella
                              o completa su recarga.
                            </p>
                          )}
                        </fieldset>

                        {field('date', 'Devolución prevista', 'date', {
                          min: limaDate(),
                        })}
                        {field('start', 'Fecha de entrega', 'date', {
                          defaultValue: limaDate(),
                        })}
                        {field(
                          'rate',
                          'Tarifa por botella sin IGV (S/)',
                          'number',
                          {
                            min: '0.01',
                            step: '0.01',
                          },
                        )}
                        <label>
                          Periodicidad
                          <select name="period">
                            <option>día</option>
                            <option>semana</option>
                            <option>mes</option>
                          </select>
                        </label>
                        {field('address', 'Dirección de entrega')}
                        {field('conditions', 'Condiciones del alquiler')}
                      </>
                    ) : (
                      <>
                        <BillingEditor
                          products={ops.products}
                          tax={ops.company.tax}
                          quote={form === 'Cotización'}
                        />
                      </>
                    )}
                  </>
                )}
                <div className="form-actions">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => Form('')}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? 'Guardando…' : 'Guardar ' + form.toLowerCase()}
                  </Button>
                </div>
              </form>
            </section>
          ) : page === 'Resumen' ? (
            <>
              <section className="metrics">
                {[
                  [
                    'Ventas de hoy',
                    cash(summary.daily),
                    summary.count +
                      ' documentos · mes: ' +
                      cash(summary.monthly),
                    Receipt,
                  ],
                  [
                    'Cuentas por cobrar',
                    cash(pending),
                    'Saldos pendientes de clientes',
                    Wallet,
                  ],
                  [
                    'Botellas disponibles',
                    available.length + ' / ' + bottles.length,
                    'Listas para una nueva entrega',
                    Cylinder,
                  ],
                  [
                    'Alquileres activos',
                    String(
                      rentals.filter(
                        (r) => !['Devuelto', 'Cancelado'].includes(r.state),
                      ).length,
                    ),
                    rentals.filter((r) => r.state === 'Vencido').length +
                      ' devolución fuera de plazo',
                    KeyRound,
                  ],
                ].map(([title, val, note, Icon]) => {
                  const I = Icon as typeof Receipt;
                  return (
                    <div className="metric" key={String(title)}>
                      <div>
                        <span>{String(title)}</span>
                        <I size={18} />
                      </div>
                      <strong>{String(val)}</strong>
                      <small>{String(note)}</small>
                    </div>
                  );
                })}
              </section>
              <div className="dashboard-grid">
                <section className="panel">
                  <div className="section-heading">
                    <div>
                      <h2>Ventas de la semana</h2>
                      <p>Importe de ventas registradas · últimos 7 días</p>
                    </div>
                    <span className="period">Últimos 7 días</span>
                  </div>
                  <div className="chart-legend">
                    <span>
                      <i /> Ventas
                    </span>
                    <strong>{cash(summary.weekly)}</strong>
                  </div>
                  {/* The grouped bars are a composite chart, not a raster image. */}
                  {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
                  <div role="img"
                    className="bar-chart"
                    aria-label="Ventas registradas en los últimos siete días."
                  >
                    <div className="axis">
                      <span>Máx.</span>
                      <span />
                      <span />
                      <span>0</span>
                    </div>
                    <div className="bars">
                      {summary.days.map(({ total: n, label, date }, i) => (
                        <div
                          className="bar-column"
                          key={date}
                          title={date + ': ' + cash(n)}
                        >
                          <div
                            className={'bar ' + (i === 6 ? 'today' : '')}
                            style={{
                              height:
                                Math.min(100, (n / summary.maximum) * 100) +
                                '%',
                            }}
                          />
                          <span>{label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
                <section className="panel attention">
                  <div className="section-heading">
                    <h2>Necesita tu atención</h2>
                    <span className="count">3</span>
                  </div>
                  {[
                    [
                      `${rentals.filter((r) => r.state === 'Vencido').length} devoluciones vencidas`,
                      'Revisa las botellas pendientes de retorno',
                      'Revisar alquiler',
                      'Alquileres',
                      Clock,
                    ],
                    [
                      `${bottles.filter((b) => b.date <= new Date(Date.parse(summary.today + 'T12:00:00Z') + 7 * 86400000).toISOString().slice(0, 10)).length} inspecciones próximas`,
                      'Inspecciones previstas en los próximos 7 días',
                      'Ver mantenimiento',
                      'Mantenimiento',
                      Wrench,
                    ],
                    [
                      `${sales.filter((s) => balance(s, ops.payments) > 0).length} comprobantes por cobrar`,
                      'Revisa los saldos de tus clientes',
                      'Gestionar cobros',
                      'Cobros',
                      Wallet,
                    ],
                  ].map(([title, sub, link, target, Icon]) => {
                    const I = Icon as typeof Clock;
                    return (
                      <button
                        key={String(title)}
                        onClick={() => go(String(target))}
                      >
                        <span className="alert-icon">
                          <I size={19} />
                        </span>
                        <div>
                          <strong>{String(title)}</strong>
                          <p>{String(sub)}</p>
                          <small>
                            {String(link)} <ArrowUpRight size={13} />
                          </small>
                        </div>
                      </button>
                    );
                  })}
                </section>
              </div>
              <div className="dashboard-grid lower">
                <section className="panel">
                  <div className="section-heading">
                    <div>
                      <h2>Estado de las botellas</h2>
                      <p>Ubicación y disponibilidad actual</p>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => go('Botellas')}
                    >
                      Ver botellas <ArrowUpRight size={15} />
                    </button>
                  </div>
                  <Data
                    heads={['Botella', 'Gas / ubicación', 'Estado']}
                    rows={bottles.slice(0, 4).map((b) => [
                      <button
                        key="cell-27540"
                        className="code-link"
                        onClick={() => D(b)}
                      >
                        {b.id}
                      </button>,
                      <div key="cell-27678">
                        <strong>{b.gas}</strong>
                        <small>{b.location}</small>
                      </div>,
                      <Badge key="cell-27837" s={b.state} />,
                    ])}
                  />
                </section>
                <section className="panel gas-panel">
                  <div className="section-heading">
                    <h2>Stock de gases</h2>
                    <button
                      className="text-button"
                      aria-label="Ver inventario"
                      onClick={() => go('Inventario')}
                    >
                      <ArrowUpRight size={17} />
                    </button>
                  </div>
                  {ops.products
                    .filter((p) => p.kind === 'Gas')
                    .slice(0, 4)
                    .map((p) => [
                      p.name.slice(0, 2),
                      p.name,
                      `${p.stock} ${p.unit}`,
                      Math.min(
                        100,
                        (p.stock / Math.max(1, p.minimum * 3)) * 100,
                      ),
                    ])
                    .map(([f, g, q, n]) => (
                      <div className="gas-row" key={g}>
                        <span className="gas-symbol">{f}</span>
                        <div>
                          <div>
                            <strong>{g}</strong>
                            <span>{q}</span>
                          </div>
                          <div className="stock-track">
                            <i style={{ width: n + '%' }} />
                          </div>
                        </div>
                      </div>
                    ))}
                  <p className="stock-note">
                    Gas disponible · Inventario registrado
                  </p>
                </section>
              </div>
            </>
          ) : (
            <>
              {!['Reportes', 'Configuración'].includes(page) && (
                <div className="toolbar">
                  <div className="search">
                    <Search size={17} />
                    <Input
                      value={query}
                      onChange={(e) => Q(e.target.value)}
                      aria-label="Buscar registros"
                      placeholder="Buscar por código, nombre o estado…"
                    />
                  </div>
                  <div className="filter-buttons">
                    {(page === 'Botellas'
                      ? ['Todos', 'Disponible', 'Alquilada']
                      : page === 'Alquileres'
                        ? ['Todos', 'Activo', 'Vencido', 'Devuelto']
                        : ['Todos']
                    ).map((f) => (
                      <button
                        className={f === filter ? 'selected' : ''}
                        key={f}
                        onClick={() => F(f)}
                      >
                        {f}
                      </button>
                    ))}
                    <button
                      onClick={async () => {
                        await logout();
                      }}
                      title="Salir"
                    >
                      <LogOut size={20} />
                    </button>
                  </div>
                  <span className="muted">Datos guardados</span>
                </div>
              )}
              {page === 'Botellas' && (
                <section className="panel">
                  <Data
                    heads={[
                      'Botella',
                      'Gas / capacidad',
                      'Estado',
                      'Ubicación actual',
                      'Próxima prueba',
                      '',
                    ]}
                    rows={bottles
                      .filter(
                        (b) =>
                          find(Object.values(b)) &&
                          (filter === 'Todos' || filter === b.state),
                      )
                      .map((b) => [
                        <button
                          key="cell-31896"
                          className="code-link"
                          onClick={() => D(b)}
                        >
                          {b.id}
                        </button>,
                        <div key="cell-32040" className="gas-cell">
                          <span className="gas-symbol">{b.symbol}</span>
                          <div>
                            {b.gas}
                            <small>{b.capacity}</small>
                          </div>
                        </div>,
                        <Badge key="cell-32353" s={b.state} />,
                        b.location,
                        b.date,
                        <Button
                          key="cell-32468"
                          variant="ghost"
                          onClick={() => D(b)}
                        >
                          Ver ficha <ChevronRight size={14} />
                        </Button>,
                      ])}
                  />
                </section>
              )}
              {page === 'Clientes' && (
                <section className="panel">
                  <Data
                    heads={[
                      'Cliente',
                      'RUC / DNI',
                      'Contacto',
                      'Saldo de comprobantes',
                      '',
                    ]}
                    rows={clients
                      .filter((c) => find(Object.values(c)))
                      .map((c) => [
                        <strong key="cell-33193">{c.name}</strong>,
                        c.doc,
                        c.contact,
                        cash(
                          sales
                            .filter((s) => s.clientId === (c.id || c.doc))
                            .reduce((n, s) => n + balance(s, ops.payments), 0),
                        ),
                        <div key="cell-33554" className="row-actions">
                          {can('Cliente') && (
                            <Button
                              variant="outline"
                              onClick={() => {
                                setTarget(c.id || c.doc);
                                setClientRuc(c.doc);
                                setRucLookup('');
                                Form('Cliente');
                              }}
                            >
                              Editar
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            onClick={() => {
                              go('Cobros');
                              Q(c.name);
                            }}
                          >
                            Ver comprobantes <ChevronRight size={14} />
                          </Button>
                        </div>,
                      ])}
                  />
                </section>
              )}
              {page === 'Alquileres' && (
                <section className="panel">
                  <Data
                    heads={[
                      'Contrato',
                      'Cliente',
                      'Botella',
                      'Devolución prevista',
                      'Estado',
                      '',
                      'Contrato PDF',
                      'Renovación',
                    ]}
                    rows={rentals
                      .filter(
                        (r) =>
                          find(Object.values(r)) &&
                          (filter === 'Todos' || filter === r.state),
                      )
                      .map((r) => [
                        r.id,
                        r.client,
                        <button
                          key="cell-35339"
                          className="code-link"
                          onClick={() =>
                            D(bottles.find((b) => b.id === r.bottle) || null)
                          }
                        >
                          {r.bottle}
                        </button>,
                        r.end,
                        <Badge key="cell-35695" s={r.state} />,
                        r.state === 'Devuelto' ? (
                          'Recibida para inspección'
                        ) : (
                          <Button
                            key="cell-35876"
                            variant="outline"
                            onClick={() => {
                              go('Devoluciones');
                              Q(r.bottle);
                            }}
                          >
                            Registrar devolución
                          </Button>
                        ),
                        ['Administrador', 'Vendedor', 'Contador'].includes(
                          state.user.role,
                        ) ? (
                          <DocumentActions
                            key="cell-36414"
                            kind="rental"
                            sourceId={r.id}
                            documents={state.documents}
                            onSaved={reload}
                            onError={N}
                          />
                        ) : null,
                        can('Renovar') &&
                        !['Devuelto', 'Cancelado'].includes(r.state) ? (
                          <Button
                            key="cell-36862"
                            variant="outline"
                            onClick={() => {
                              setTarget(r.id);
                              Form('Renovar');
                            }}
                          >
                            Renovar
                          </Button>
                        ) : null,
                      ])}
                  />
                  <div className="table-footer">
                    Cada devolución envía la botella a inspección antes de
                    volver a estar disponible.
                  </div>
                </section>
              )}
              {['Ventas', 'Cotizaciones'].includes(page) && (
                <>
                  <section className="panel operation-panel operation-panel--records">
                    <header className="operation-panel-heading"><Receipt size={22} aria-hidden="true" /><div><h2>{page === 'Ventas' ? 'Ventas y comprobantes registrados' : 'Cotizaciones registradas'}</h2><p>{page === 'Ventas' ? 'Consulta documentos, su estado y los PDF. Las anulaciones y devoluciones se gestionan en los bloques inferiores.' : 'Consulta propuestas y convierte las aceptadas en ventas.'}</p></div></header>
                    <Data
                      heads={[
                        'Documento',
                        'Cliente / concepto',
                        'Importe',
                        'Estado',
                        '',
                        'Documento PDF',
                      ]}
                      rows={(page === 'Cotizaciones' ? quotes : sales)
                        .filter((s) => find(Object.values(s)))
                        .map((s) => [
                          <strong key="cell-38135">{s.id}</strong>,
                          <div key="cell-38186">
                            {s.client}
                            <small>{s.concept}</small>
                          </div>,
                          cash(s.total),
                          <Badge key="cell-38387" s={s.state} />,
                          page === 'Cotizaciones' ? (
                            s.saleId ? (
                              <button
                                key="cell-38531"
                                className="code-link"
                                onClick={() => {
                                  go('Ventas');
                                  Q(s.saleId!);
                                }}
                              >
                                Ver venta {s.saleId}
                              </button>
                            ) : (
                              <Button
                                key="cell-38962"
                                variant="outline"
                                disabled={!can('Convertir cotización')}
                                onClick={() => {
                                  setTarget(s.id);
                                  Form('Convertir cotización');
                                }}
                              >
                                Convertir en venta
                              </Button>
                            )
                          ) : s.state === 'Pendiente' ? (
                            <Button
                              key="cell-39532"
                              variant="outline"
                              onClick={() => {
                                go('Cobros');
                                Q(s.id);
                              }}
                            >
                              Registrar pago
                            </Button>
                          ) : s.state === 'Pagado' ? (
                            'Sin saldo pendiente'
                          ) : (
                              s.state === 'Anulado' ? 'Documento anulado' : 'Propuesta en borrador'
                          ),
                          <DocumentActions
                            key="cell-40114"
                            kind={page === 'Cotizaciones' ? 'quote' : 'sale'}
                            sourceId={s.id}
                            documents={state.documents}
                            onSaved={reload}
                            onError={N}
                          />,
                        ])}
                    />
                  </section>
                  <p className="info-note">
                    Documentos internos guardados. No se emiten comprobantes
                    electrónicos ni se envían a SUNAT.
                  </p>
                </>
              )}
              {page === 'Mi acceso' && localMode && <LocalPasswords state={state} reload={reload} notice={N} />}
              {page === 'Compras' && <Purchases state={state} command={command} saving={saving} reload={reload} notice={N} />}
              {page === 'Almacenes' && <Warehouses state={state} command={command} saving={saving} notice={N} />}
              {page === 'Reparto' && <Dispatch state={state} command={command} saving={saving} notice={N} openDeliveries={() => go('Entregas')} />}
              {page === 'Caja' && <CashRegister state={state} command={command} saving={saving} reload={reload} notice={N} />}
              {page === 'Cobros' && <GuaranteeSettlement state={state} command={command} saving={saving} reload={reload} notice={N} />}
              {['Ventas', 'Cobros'].includes(page) && <Cancellations key={page + '-cancellations'} state={state} command={command} saving={saving} reload={reload} notice={N} />}
              {['Alquileres', 'Cobros'].includes(page) && (
                <RentalCharges
                  key={page + '-charges'}
                  state={state}
                  command={command}
                  saving={saving}
                  reload={reload}
                  notice={N}
                  collect={() => go('Cobros')}
                />
              )}
              {[
                'Inventario',
                'Cobros',
                'Entregas',
                'Devoluciones',
                'Mantenimiento',
                'Reportes',
                'Configuración',
              ].includes(page) && (
                <ExtendedViews
                  key={page}
                  page={page}
                  query={query}
                  ops={ops}
                  bottles={bottles}
                  clients={clients}
                  rentals={rentals}
                  sales={sales}
                  notice={N}
                  command={command}
                  saving={saving}
                  documents={state.documents}
                  reload={reload}
                  actions={state.actions}
                />
              )}
              {page === 'Entregas' && <DeliveryEvidence state={state} reload={reload} notice={N} />}
            </>
          )}
          <footer className="page-footer">
            <span>VegaFact · Gestión de gases y cilindros</span>
            <span>
              <i className="live-dot" />{' '}
              {localMode
                ? 'En este equipo · Datos guardados'
                : 'Datos guardados'}
            </span>
          </footer>
        </main>
      </div>
      <Sheet
        open={!!detail}
        onOpenChange={(o) => {
          if (!o) D(null);
        }}
      >
        <SheetContent className="bottle-sheet">
          <SheetHeader>
            <SheetTitle>Ficha de botella</SheetTitle>
            <SheetDescription>
              Identidad e historial individual
            </SheetDescription>
          </SheetHeader>
          {detail && (
            <div className="bottle-detail">
              <span className="large-gas">{detail.symbol}</span>
              <h2>{detail.id}</h2>
              <Badge s={detail.state} />
              <dl>
                <dt>Gas permitido</dt>
                <dd>{detail.gas}</dd>
                <dt>Capacidad</dt>
                <dd>{detail.capacity}</dd>
                <dt>Propietario de ejemplo</dt>
                <dd>Vega Gases</dd>
                <dt>Ubicación actual</dt>
                <dd>{detail.location}</dd>
                <dt>Próxima prueba</dt>
                <dd>{detail.date}</dd>
              </dl>
              <h3>Historial de movimientos</h3>
              <div className="timeline">
                {ops.history.filter((h) => h.bottle === detail.id).length ? (
                  ops.history
                    .filter((h) => h.bottle === detail.id)
                    .slice()
                    .reverse()
                    .map((h) => (
                      <div key={h.id}>
                        <i />
                        <strong>{h.action}</strong>
                        <small>
                          {h.date} · {h.location}
                        </small>
                        <small>{h.note}</small>
                      </div>
                    ))
                ) : (
                  <p className="info-note">
                    No hay movimientos registrados para esta botella.
                  </p>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </SidebarProvider>
  );
}
