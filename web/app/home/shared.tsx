'use client';
import { LayoutDashboard, Users, Receipt, KeyRound, Cylinder, Boxes, Truck, Wrench, Wallet, BarChart3, Settings } from 'lucide-react';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';

export const nav = [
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
