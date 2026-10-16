'use client';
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
import { ExtendedViews } from './extended-views';
import { Wind, BarChart3, Plus, ChevronRight, Search, Bell, LogOut, Download, QrCode } from 'lucide-react';
import { technicalRoles } from '@/lib/maintenance';
import { labelsUrl } from '@/lib/qr';
import { SidebarProvider, Sidebar, SidebarHeader, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuItem, SidebarMenuButton, SidebarTrigger, useSidebar } from '@/components/ui/sidebar';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { nav, navItemOf, pageVisible, Badge } from './home/shared';
import { useHomeContext } from './home/use-home-context';
import { ScanButton } from './scan-button';
import { FiscalCredentials, FiscalPanel, FiscalSeries } from './fiscal-panel';
import { TransportGuides } from './transport-guides';
import { HomeForm } from './home/form';
import { DashboardView } from './home/dashboard';
import { BottlesView } from './home/bottles';
import { ClientsView } from './home/clients';
import { RentalsView } from './home/rentals';
import { SalesView } from './home/sales';

/** Built for the cloud: same sign-in, different wording. */
const cloud = process.env.NEXT_PUBLIC_VEGA_CLOUD === '1';

/** One line under each page title saying what the page is for. */
const pageSubtitles: Record<string, string> = {
  Resumen: 'Operación actual · Datos guardados en tu empresa',
  Clientes: 'Datos, direcciones de entrega, crédito y estado de cuenta de cada cliente.',
  Ventas: 'Ventas registradas, pagos y documentos en PDF.',
  Comprobantes: 'Facturas y boletas electrónicas emitidas con ApiFact y su estado en SUNAT.',
  Anulaciones: 'Corrige ventas registradas y controla las devoluciones de dinero.',
  Cargos: 'Calcula los periodos de alquiler pendientes y regístralos como deuda del cliente.',
  Cotizaciones: 'Propuestas para tus clientes, listas para convertirse en venta.',
  Botellas: 'Cada cilindro con identidad, ubicación e historial propios.',
  Alquileres: 'Controla entregas, vencimientos y el retorno de cada botella.',
  Inventario: 'Productos, existencias, movimientos, conteos físicos y kardex.',
  Almacenes: 'Dónde está cada producto y las transferencias entre locales.',
  Entregas: 'Entregas programadas, devoluciones de botellas y su evidencia.',
  Reparto: 'Rutas por conductor y vehículo, carga, incidencias y reprogramación.',
  Guias: 'Guías de remisión de cada traslado: entregas, ventas y transferencias.',
  Devoluciones: 'Entregas programadas, devoluciones de botellas y su evidencia.',
  Mantenimiento: 'Pruebas hidrostáticas, inspecciones y órdenes técnicas.',
  Cobros: 'Saldos por cobrar, pagos recibidos, garantías y penalidades.',
  Caja: 'Apertura, movimientos y cierre de caja del día.',
  Compras: 'Órdenes de compra, recepciones, proveedores y pagos.',
  Reportes: 'Ventas, rentabilidad, botellas y cuentas por cobrar por periodo.',
  Configuración: 'Empresa, usuarios, permisos e integraciones.',
  'Mi acceso': 'Tu contraseña y el acceso a tu cuenta.',
};

/** Pages whose lists the search box filters; elsewhere it would do nothing. */
const searchPages = ['Clientes', 'Ventas', 'Cotizaciones', 'Alquileres', 'Botellas', 'Cobros', 'Inventario', 'Entregas', 'Devoluciones', 'Mantenimiento'];
/** Pages where a scanned bottle code is useful. */
const scanPages = ['Botellas', 'Alquileres', 'Entregas', 'Devoluciones', 'Mantenimiento'];
const filters: Record<string, string[]> = { Botellas: ['Todos', 'Disponible', 'Alquilada'], Alquileres: ['Todos', 'Activo', 'Vencido', 'Devuelto'] };
const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '·';

/** On phones the menu is a sheet over the page; close it once a section is chosen. */
function CloseMenuOnNavigate({ page }: { page: string }) {
  const { setOpenMobile } = useSidebar();
  useEffect(() => { setOpenMobile(false); }, [page, setOpenMobile]);
  return null;
}

export default function Home() {
  const ctx = useHomeContext();
  const { localMode, state, loading, saving, error, status, reload, command, ops, bottles, clients, rentals, sales, page, query, Q, filter, F, form, Form, notice, N, detail, D, setTarget, setClientRuc, setRucLookup, can, logout, go, exportCSV, action } = ctx;
  // The menu area this page belongs to, and its sibling pages shown as tabs.
  const area = navItemOf(page);
  const tabs = area?.pages.filter((p) => pageVisible(state.pages, p.id)) ?? [];
  const currentTab = area?.aliases?.includes(page) ? area.pages[0].id : page;
  const initials = initialsOf(state.user?.name ?? '');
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
            {localMode ? (cloud ? 'Entrar' : 'Entrar en este equipo') : 'Continuar con ChatGPT'}
          </a>
        ) : (
          <Button onClick={() => void reload()}>Reintentar conexión</Button>
        )}
        {localMode && (
          <p>{cloud ? 'Acceso con tu correo y contraseña. Los registros y PDF se guardan en el servidor de tu empresa.' : 'Acceso local de este equipo. Los registros y PDF se guardan en esta PC.'}</p>
        )}
      </main>
    );
  return (
    <SidebarProvider>
      <CloseMenuOnNavigate page={page} />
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
                  .map((item) => ({ item, first: item.pages.find((p) => pageVisible(state.pages, p.id)) }))
                  .filter(({ first }) => first)
                  .map(({ item, first }) => (
                    <SidebarMenuItem key={item.label}>
                      <SidebarMenuButton
                        isActive={area === item}
                        aria-current={area === item ? 'page' : undefined}
                        onClick={() => go(first!.id)}
                      >
                        <item.icon />
                        <span>{item.label}</span>
                        {item.label === 'Alquileres' && (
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
          <div className="profile">
            <button
              className="profile__account"
              disabled={!state.pages.includes('Mi acceso')}
              title="Mi acceso: contraseña y cuenta"
              onClick={() => go('Mi acceso')}
            >
              <span className="avatar">{initials}</span>
              <span>
                <strong>{state.user.name}</strong>
                <small>{state.user.role}</small>
              </span>
            </button>
            <button className="profile__logout" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={() => { void logout(); }}>
              <LogOut size={16} />
            </button>
          </div>
        </SidebarFooter>
      </Sidebar>
      <div className="app-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <SidebarTrigger aria-label="Abrir o cerrar navegación" />
            <span>{ops.company.name || 'Mi empresa'}</span>
            <ChevronRight size={14} />
            <strong>{area?.label ?? page}</strong>
          </div>
          <div className="top-right">
            <span className="demo-tag">
              {saving ? 'Guardando…' : 'Conectado'}
            </span>
            {/* Alerts live in "Necesita tu atención" on the summary. */}
            <button aria-label="Ver alertas en el resumen" title="Alertas" onClick={() => go('Resumen')}>
              <Bell size={19} />
            </button>
          </div>
        </header>
        <main className="main" id="main-content" tabIndex={-1}>
          <div className="page-heading">
            <div>
              <h1>{page === 'Resumen' ? 'Tu operación, de un vistazo' : area?.label ?? page}</h1>
              <p>
                {pageSubtitles[page] ?? 'Gestiona tu operación'}
              </p>
            </div>
            {/* While a form is open, its own buttons are the only actions. */}
            {!form && <div className="heading-actions">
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
            </div>}
          </div>
          {tabs.length > 1 && !form && (
            <nav className="page-tabs" aria-label={`Secciones de ${area!.label}`}>
              {tabs.map((t) => (
                <button key={t.id} aria-current={currentTab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
                  {t.label}
                </button>
              ))}
            </nav>
          )}
          {notice && (
            <output className="notice">
              {notice}
              <button aria-label="Cerrar aviso" onClick={() => N('')}>
                ×
              </button>
            </output>
          )}
          {form ? (
            <HomeForm {...ctx} />
          ) : page === 'Resumen' ? (
            <DashboardView {...ctx} />
          ) : (
            <>
              {searchPages.includes(page) && (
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
                  {scanPages.includes(page) && <ScanButton
                    compact
                    label="Escanear botella"
                    onCode={(code) => {
                      const bottle = bottles.find((b) => b.id === code);
                      if (!bottle) {
                        N(`No hay una botella registrada con el código ${code}.`);
                        return;
                      }
                      // Filters the current page by the code (on Botellas, the cylinder's row and sheet link).
                      Q(code);
                      F('Todos');
                    }}
                  />}
                  {filters[page] && (
                    <div className="filter-buttons">
                      {filters[page].map((f) => (
                        <button className={f === filter ? 'selected' : ''} aria-pressed={f === filter} key={f} onClick={() => F(f)}>
                          {f}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {page === 'Botellas' && (
                <BottlesView {...ctx} />
              )}
              {page === 'Clientes' && (
                <ClientsView {...ctx} />
              )}
              {page === 'Alquileres' && (
                <RentalsView {...ctx} />
              )}
              {['Ventas', 'Cotizaciones'].includes(page) && (
                <SalesView {...ctx} />
              )}
              {page === 'Mi acceso' && localMode && <LocalPasswords state={state} reload={reload} notice={N} />}
              {page === 'Compras' && <Purchases state={state} command={command} saving={saving} reload={reload} notice={N} />}
              {page === 'Almacenes' && <Warehouses state={state} command={command} saving={saving} notice={N} />}
              {page === 'Reparto' && <Dispatch state={state} command={command} saving={saving} notice={N} openDeliveries={() => go('Entregas')} />}
              {page === 'Caja' && <CashRegister state={state} command={command} saving={saving} reload={reload} notice={N} />}
              {page === 'Comprobantes' && <FiscalPanel state={state} reload={reload} notice={N} command={command} />}
              {page === 'Anulaciones' && <Cancellations state={state} command={command} saving={saving} reload={reload} notice={N} />}
              {page === 'Guias' && <TransportGuides state={state} command={command} saving={saving} reload={reload} notice={N} deliveries={ops.deliveries} sales={sales} />}
              {page === 'Cargos' && <RentalCharges state={state} command={command} saving={saving} reload={reload} notice={N} collect={() => go('Cobros')} />}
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
                  clientAddresses={state.clientAddresses}
                  apiFactReady={state.apiFactReady}
                  evidence={<DeliveryEvidence state={state} reload={reload} notice={N} />}
                  guarantees={<GuaranteeSettlement state={state} command={command} saving={saving} reload={reload} notice={N} />}
                  fiscal={<>
                    {can('Serie fiscal') && <FiscalSeries state={state} command={command} saving={saving} notice={N} />}
                    {state.user.role === 'Administrador' && state.apiFactReady && <FiscalCredentials notice={N} />}
                  </>}
                />
              )}
            </>
          )}
          <footer className="page-footer">
            <span>VegaFact · Gestión de gases y cilindros</span>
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
                <dt>Propietario</dt>
                <dd>{detail.owner || 'Empresa'}</dd>
                {detail.serial && (
                  <>
                    <dt>Serie</dt>
                    <dd>{detail.serial}{detail.brand ? ` · ${detail.brand}` : ''}</dd>
                  </>
                )}
                <dt>Ubicación actual</dt>
                <dd>{detail.location}</dd>
                <dt>Última prueba hidrostática</dt>
                <dd>{detail.lastTest || 'Sin registro'}</dd>
                <dt>Próxima prueba hidrostática</dt>
                <dd>{detail.date}</dd>
                <dt>Próxima inspección periódica</dt>
                <dd>{detail.nextInspection || 'Sin programar'}</dd>
              </dl>
              {technicalRoles.includes(state.user.role) && (
                <Button variant="outline" onClick={() => window.open(labelsUrl([detail.id]), '_blank', 'noopener')}>
                  <QrCode size={16} aria-hidden="true" />
                  Imprimir etiqueta QR
                </Button>
              )}
              <h3>Historial técnico</h3>
              <div className="timeline">
                {ops.orders.some((o) => o.bottle === detail.id) ? (
                  ops.orders
                    .filter((o) => o.bottle === detail.id)
                    .map((o) => (
                      <div key={o.id}>
                        <i />
                        <strong>{o.type}</strong>
                        <small>
                          {o.completedDate || o.date} · {o.technician} · {o.state === 'Pendiente' ? 'Pendiente' : o.result}
                        </small>
                        {o.disposition && <small>Destino: {o.disposition}</small>}
                      </div>
                    ))
                ) : (
                  <p className="info-note">No hay trabajos técnicos registrados para esta botella.</p>
                )}
              </div>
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

