'use client';
import { RentalCharges } from './rental-charges';
import { Cancellations } from './cancellations';
import { CashRegister } from './cash-register';
import { GuaranteeSettlement } from './guarantee-settlement';
import { LocalLogin } from './local-login';
import { VegaBrand } from './vega-brand';
import { CompanySwitcher } from './company-switcher';
import { LocalPasswords } from './local-passwords';
import { Purchases } from './purchases';
import { Warehouses } from './warehouses';
import { Dispatch } from './dispatch';
import { DeliveryEvidence } from './delivery-evidence';
import { ExtendedViews } from './extended-views';
import { BarChart3, Plus, Search, LogOut, Download, QrCode, Menu, X } from 'lucide-react';
import { technicalRoles } from '@/lib/maintenance';
import { labelsUrl } from '@/lib/qr';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { nav, navItemOf, pageVisible, Badge, GasRider } from './home/shared';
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
import { DocumentDialog } from './document-dialog';
import { MessagingSettings } from './views/messaging-settings';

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

export default function Home() {
  const ctx = useHomeContext();
  const { localMode, state, loading, saving, error, status, reload, command, ops, bottles, clients, rentals, sales, page, query, Q, filter, F, form, Form, notice, N, detail, D, setTarget, setClientRuc, setRucLookup, can, logout, go, exportCSV, action } = ctx;
  // The menu area this page belongs to, and its sibling pages shown as tabs.
  const area = navItemOf(page);
  const tabs = area?.pages.filter((p) => pageVisible(state.pages, p.id)) ?? [];
  const currentTab = area?.aliases?.includes(page) ? area.pages[0].id : page;
  const initials = initialsOf(state.user?.name ?? '');
  // The phone menu is a drawer over the tray; choosing an area or pressing Escape closes it.
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [menuOpen]);
  if (loading)
    return (
      <main className="loading-screen" aria-busy="true">
        <VegaBrand />
        <h1>Conectando con VegaFact</h1>
        <output>Cargando la información guardada…</output>
      </main>
    );
  if (error && status === 401 && localMode) return <LocalLogin reload={reload} />;
  if (error)
    return (
      <main className="loading-screen">
        <VegaBrand />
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
  const areas = nav.flatMap(([, items]) => items)
    .map((item) => ({ item, first: item.pages.find((p) => pageVisible(state.pages, p.id)) }))
    .filter(({ first }) => first);
  // On phones the four most used areas sit in the thumb strip; the rest open from "Menú".
  const strip = ['Resumen', 'Botellas', 'Entregas', 'Ventas', 'Alquileres', 'Clientes']
    .map((label) => areas.find(({ item }) => item.label === label)).filter(Boolean).slice(0, 4) as typeof areas;
  const activeRentals = rentals.filter((r) => r.state !== 'Devuelto').length;
  const showActions = !form && ['Resumen', 'Clientes', 'Botellas', 'Alquileres', 'Ventas', 'Cotizaciones'].includes(page);
  return (
    <div className="k-shell" data-menu={menuOpen ? 'open' : undefined}>
      <a className="skip-link" href="#main-content">Ir al contenido</a>
      <header className="k-topbar">
        <button className="k-topbar__menu" aria-label="Abrir menú" aria-expanded={menuOpen} aria-controls="k-rail" onClick={() => setMenuOpen(true)}>
          <Menu size={20} aria-hidden="true" />
        </button>
        <VegaBrand />
        <span className="k-saving" aria-live="polite">{saving ? 'Guardando…' : ''}</span>
      </header>
      <div className="k-rail-scrim" aria-hidden="true" onClick={() => setMenuOpen(false)} />
      <nav id="k-rail" className="k-rail" aria-label="Áreas de VegaFact">
        <div className="k-rail__head">
          <VegaBrand />
          <button className="k-rail__close" aria-label="Cerrar menú" onClick={() => setMenuOpen(false)}><X size={20} aria-hidden="true" /></button>
        </div>
        <CompanySwitcher name={ops.company.name} warehouse={ops.company.warehouse} />
        {nav.map(([group, items]) => {
          const visible = items.filter((item) => areas.some((x) => x.item === item));
          if (!visible.length) return null;
          return (
            <div className="k-rail__group" key={group}>
              <span className="k-rail__label">{group.charAt(0) + group.slice(1).toLowerCase()}</span>
              {visible.map((item) => (
                <button
                  key={item.label}
                  className="k-tab"
                  aria-current={area === item ? 'page' : undefined}
                  onClick={() => { go(areas.find((x) => x.item === item)!.first!.id); setMenuOpen(false); }}
                >
                  <item.icon size={17} aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.label === 'Alquileres' && activeRentals > 0 && <span className="k-tab__count">{activeRentals}</span>}
                </button>
              ))}
            </div>
          );
        })}
        <div className="k-rail__foot">
          <button
            className="k-account"
            disabled={!state.pages.includes('Mi acceso')}
            title="Mi acceso: contraseña y cuenta"
            onClick={() => { go('Mi acceso'); setMenuOpen(false); }}
          >
            <span className="k-account__initials" aria-hidden="true">{initials}</span>
            <span><strong>{state.user.name}</strong><small>{state.user.role}</small></span>
          </button>
          <button className="k-icon-button" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={() => { void logout(); }}>
            <LogOut size={17} aria-hidden="true" />
          </button>
        </div>
      </nav>
      <main className="k-tray" id="main-content" tabIndex={-1}>
        <div className="k-tray__label">
          <div>
            <h1>{area?.label ?? page}</h1>
            <p>{pageSubtitles[page] ?? 'Gestiona tu operación'}</p>
          </div>
          {/* While a form is open, its own buttons are the only actions. */}
          {showActions && (
            <div className="heading-actions">
              <Button
                variant="outline"
                onClick={() => page === 'Resumen' ? go(state.pages.includes('Reportes') ? 'Reportes' : 'Botellas') : exportCSV()}
              >
                {page === 'Resumen' ? <BarChart3 size={16} aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
                {page === 'Resumen' ? (state.pages.includes('Reportes') ? 'Ver reportes' : 'Ver botellas') : 'Exportar CSV'}
              </Button>
              <Button
                disabled={!can(action) || saving}
                onClick={() => {
                  setTarget('');
                  if (action === 'Cliente') { setClientRuc(''); setRucLookup(''); }
                  Form(action);
                }}
              >
                <Plus size={17} aria-hidden="true" />
                {action === 'Cliente' || action === 'Alquiler' ? 'Nuevo' : 'Nueva'} {action.toLowerCase()}
              </Button>
            </div>
          )}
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
        <div className="k-tray__body">
          <DocumentDialog request={ctx.documentRequest} state={ctx.state} reload={ctx.reload} close={() => ctx.openDocument(null)} />
          {notice && (
            <output className="notice">
              <span>{notice}</span>
              <button aria-label="Cerrar aviso" onClick={() => N('')}>
                <X size={16} aria-hidden="true" />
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
                    <Search size={17} aria-hidden="true" />
                    <Input
                      value={query}
                      onChange={(e) => Q(e.target.value)}
                      aria-label="Buscar registros"
                      placeholder="Código, nombre o estado"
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
              {page === 'Comprobantes' && <FiscalPanel state={state} reload={reload} notice={N} command={command} openDocument={ctx.openDocument} />}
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
                  mailReady={state.delivery.email}
                  evidence={<DeliveryEvidence state={state} reload={reload} notice={N} />}
                  guarantees={<GuaranteeSettlement state={state} command={command} saving={saving} reload={reload} notice={N} />}
                  fiscal={<>
                    {can('Serie fiscal') && <FiscalSeries state={state} command={command} saving={saving} notice={N} />}
                    {state.user.role === 'Administrador' && state.apiFactReady && <FiscalCredentials notice={N} />}
                    {state.user.role === 'Administrador' && <MessagingSettings reload={reload} notice={N} />}
                  </>}
                />
              )}
            </>
          )}
        </div>
      </main>
      <nav className="k-strip" aria-label="Accesos rápidos">
        {strip.map(({ item, first }) => (
          <button key={item.label} aria-current={area === item ? 'page' : undefined} onClick={() => go(first!.id)}>
            <item.icon size={20} aria-hidden="true" />
            <span>{item.label}</span>
          </button>
        ))}
        <button aria-expanded={menuOpen} aria-controls="k-rail" onClick={() => setMenuOpen(true)}>
          <Menu size={20} aria-hidden="true" />
          <span>Menú</span>
        </button>
      </nav>
      <Sheet
        open={!!detail}
        onOpenChange={(o) => {
          if (!o) D(null);
        }}
      >
        <SheetContent className="bottle-sheet">
          {detail && (
            <>
              <SheetHeader className="bottle-card__head">
                <GasRider symbol={detail.symbol} gas={detail.gas} large />
                <div>
                  <SheetTitle className="bottle-card__id">{detail.id}</SheetTitle>
                  <SheetDescription>{detail.gas} · {detail.capacity}</SheetDescription>
                </div>
                <Badge s={detail.state} />
              </SheetHeader>
              <div className="bottle-detail">
                <dl className="ledger-lines">
                  <div><dt>Ubicación actual</dt><dd>{detail.location}</dd></div>
                  <div><dt>Propietario</dt><dd>{detail.owner || 'Empresa'}</dd></div>
                  {detail.serial && <div><dt>Serie</dt><dd>{detail.serial}{detail.brand ? ` · ${detail.brand}` : ''}</dd></div>}
                  <div><dt>Última prueba hidrostática</dt><dd>{detail.lastTest || 'Sin registro'}</dd></div>
                  <div><dt>Próxima prueba hidrostática</dt><dd>{detail.date}</dd></div>
                  <div><dt>Próxima inspección periódica</dt><dd>{detail.nextInspection || 'Sin programar'}</dd></div>
                </dl>
                {technicalRoles.includes(state.user.role) && (
                  <Button variant="outline" onClick={() => window.open(labelsUrl([detail.id]), '_blank', 'noopener')}>
                    <QrCode size={16} aria-hidden="true" />
                    Imprimir etiqueta QR
                  </Button>
                )}
                <h3>Historial técnico</h3>
                <ol className="timeline">
                  {ops.orders.some((o) => o.bottle === detail.id) ? (
                    ops.orders
                      .filter((o) => o.bottle === detail.id)
                      .map((o) => (
                        <li key={o.id}>
                          <time>{o.completedDate || o.date}</time>
                          <div>
                            <strong>{o.type}</strong>
                            <small>{o.technician} · {o.state === 'Pendiente' ? 'Pendiente' : o.result}</small>
                            {o.disposition && <small>Destino: {o.disposition}</small>}
                          </div>
                        </li>
                      ))
                  ) : (
                    <li className="timeline__empty">No hay trabajos técnicos registrados para esta botella.</li>
                  )}
                </ol>
                <h3>Historial de movimientos</h3>
                <ol className="timeline">
                  {ops.history.some((h) => h.bottle === detail.id) ? (
                    ops.history
                      .filter((h) => h.bottle === detail.id)
                      .slice()
                      .reverse()
                      .map((h) => (
                        <li key={h.id}>
                          <time>{h.date}</time>
                          <div>
                            <strong>{h.action}</strong>
                            <small>{h.location}{h.note ? ` · ${h.note}` : ''}</small>
                          </div>
                        </li>
                      ))
                  ) : (
                    <li className="timeline__empty">No hay movimientos registrados para esta botella.</li>
                  )}
                </ol>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

