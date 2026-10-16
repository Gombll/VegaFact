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
export function Badge({ s }: { s: string }) {
  return (
    <span
      className={
        'status ' +
        (/Dañada|Retirada|Rechazado|Perdida/.test(s)
          ? 'red'
          : /Vencido|Pendiente|mantenimiento/.test(s)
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
