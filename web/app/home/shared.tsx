'use client';
import { LayoutDashboard, Users, Receipt, KeyRound, Cylinder, Boxes, Truck, Wrench, Wallet, BarChart3, Settings, ShoppingCart } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';

/** One menu entry per area; areas with several pages show them as tabs under the title. */
export type NavItem = { label: string; icon: LucideIcon; pages: { id: string; label: string }[]; aliases?: string[] };
export const nav: [string, NavItem[]][] = [
  ['PRINCIPAL', [
    { label: 'Resumen', icon: LayoutDashboard, pages: [{ id: 'Resumen', label: 'Resumen' }] },
    { label: 'Clientes', icon: Users, pages: [{ id: 'Clientes', label: 'Clientes' }] },
    { label: 'Ventas', icon: Receipt, pages: [
      { id: 'Ventas', label: 'Ventas' },
      { id: 'Cotizaciones', label: 'Cotizaciones' },
      { id: 'Comprobantes', label: 'Comprobantes electrónicos' },
      { id: 'Anulaciones', label: 'Anulaciones y reembolsos' },
    ] },
    { label: 'Cobros y caja', icon: Wallet, pages: [
      { id: 'Cobros', label: 'Por cobrar y garantías' },
      { id: 'Cargos', label: 'Cargos de alquiler' },
      { id: 'Caja', label: 'Caja' },
    ] },
  ]],
  ['OPERACIÓN', [
    { label: 'Alquileres', icon: KeyRound, pages: [{ id: 'Alquileres', label: 'Alquileres' }] },
    { label: 'Botellas', icon: Cylinder, pages: [{ id: 'Botellas', label: 'Botellas' }] },
    // Deliveries and returns share one screen with its own tabs.
    { label: 'Entregas', icon: Truck, pages: [{ id: 'Entregas', label: 'Entregas y devoluciones' }, { id: 'Reparto', label: 'Reparto' }, { id: 'Guias', label: 'Guías de remisión' }], aliases: ['Devoluciones'] },
    { label: 'Mantenimiento', icon: Wrench, pages: [{ id: 'Mantenimiento', label: 'Mantenimiento' }] },
  ]],
  ['INVENTARIO', [
    { label: 'Inventario', icon: Boxes, pages: [{ id: 'Inventario', label: 'Productos y kardex' }, { id: 'Almacenes', label: 'Almacenes' }] },
    { label: 'Compras', icon: ShoppingCart, pages: [{ id: 'Compras', label: 'Compras' }] },
  ]],
  ['ADMINISTRACIÓN', [
    { label: 'Reportes', icon: BarChart3, pages: [{ id: 'Reportes', label: 'Reportes' }] },
    { label: 'Configuración', icon: Settings, pages: [{ id: 'Configuración', label: 'Configuración' }] },
  ]],
];
/** Pages without their own permission take it from the page they extend. */
const pageAccess: Record<string, string> = { Comprobantes: 'Ventas', Anulaciones: 'Ventas', Cargos: 'Cobros', Guias: 'Entregas' };
export const pageVisible = (allowed: string[], id: string) => allowed.includes(pageAccess[id] ?? id);
export const navItemOf = (page: string) => nav.flatMap(([, items]) => items).find((i) => i.pages.some((p) => p.id === page) || i.aliases?.includes(page));
export const cash = (n: number) =>
  new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(
    n,
  );
/** Status as a rubber stamp; its ink follows what the state means, not where it appears. */
export const stampTone = (s: string) =>
  /Dañada|Retirada|Rechazado|Perdida|Anulad|Vencid/.test(s) ? 'red'
    : /Pendiente|mantenimiento|Por vencer|Parcial/.test(s) ? 'amber'
      : /Disponible|Pagado|Devuelto|Aceptad|Completad|Entregad/.test(s) ? 'green'
        : 'blue';
export function Badge({ s }: { s: string }) {
  return <span className={'status ' + stampTone(s)}>{s}</span>;
}
/** Each gas keeps one ink everywhere it is named: rider, stock line and filter. */
const gasKeys: [RegExp, string][] = [
  [/^O|Ox[ií]geno/i, 'o2'], [/^N|Nitr[oó]geno/i, 'n2'], [/^CO|Di[oó]xido/i, 'co2'], [/^Ar|Arg[oó]n/i, 'ar'],
  [/^C₂H₂|^C2H2|Acetileno/i, 'c2h2'], [/GLP|Propano|Butano/i, 'glp'], [/^He|Helio/i, 'he'], [/Mezcla|Mix/i, 'mix'],
];
export const gasKey = (...names: (string | undefined)[]) => {
  // The full gas name is checked first: a symbol alone like "C₂H₂" would also match carbon dioxide's "C".
  for (const n of [...names].reverse()) for (const [re, key] of gasKeys) if (n && re.test(n)) return key;
  return 'other';
};
/** Chemical symbol for a gas named only by its product name. */
const gasSymbols: Record<string, string> = { o2: 'O₂', n2: 'N₂', co2: 'CO₂', ar: 'Ar', c2h2: 'C₂H₂', glp: 'GLP', he: 'He', mix: 'Mez' };
export const gasSymbol = (name: string) => gasSymbols[gasKey(name)] ?? name.slice(0, 2);
export function GasRider({ symbol, gas, large }: { symbol: string; gas?: string; large?: boolean }) {
  return <span className={'gas-symbol' + (large ? ' gas-symbol--large' : '')} data-gas={gasKey(symbol, gas)} title={gas}>{symbol}</span>;
}
export function Data({ heads, rows }: { heads: string[]; rows: React.ReactNode[][] }) {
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
                <TableCell key={j} data-label={heads[j] || undefined}>{c}</TableCell>
              ))}
            </TableRow>
          ))
        ) : (
          <TableRow data-empty="">
            <TableCell colSpan={heads.length}>
              <div className="empty">
                No hay tarjetas con esa búsqueda. Prueba con otro código, nombre o estado.
              </div>
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}
