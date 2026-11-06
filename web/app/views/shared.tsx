'use client';
import type { SavedDocument } from '../document-actions';
import type { Command } from '../use-vega-state';
import type { ReactNode, SyntheticEvent } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from '@/components/ui/table';
import { safeCsv } from '@/lib/operations';
import type {
  Operations,
  Bottle,
  Client,
  Rental,
  Sale,
} from '@/lib/operations';
export type Props = {
  actions: string[];
  page: string;
  query: string;
  ops: Operations;
  bottles: Bottle[];
  clients: Client[];
  rentals: Rental[];
  sales: Sale[];
  notice: (text: string) => void;
  command: Command;
  saving: boolean;
  documents: SavedDocument[];
  reload: () => Promise<void>;
  clientAddresses: { id: string; client: string; label: string; address: string; contact: string; phone: string; ubigeo: string }[];
  /** Electronic invoicing settings, shown in Configuración → Integraciones. */
  fiscal?: ReactNode;
  /** Penalties and guarantee settlement, shown in Cobros → Garantías. */
  guarantees?: ReactNode;
  /** Proof of delivery (receiver, photo, signature), shown in Entregas → Constancias. */
  evidence?: ReactNode;
  apiFactReady?: boolean;
  /** Outgoing e-mail configured on the server (SMTP_URL and MAIL_FROM). */
  mailReady?: boolean;
};
/** Page state and actions owned by ExtendedViews and shared by every view. */
export type ViewContext = Props & {
  can: (action: string) => boolean;
  result: string;
  setResult: (value: string) => void;
  form: string;
  setForm: (value: string) => void;
  target: string;
  setTarget: (value: string) => void;
  open: (name: string, id?: string) => void;
  match: (values: unknown[]) => boolean;
  filtered: <T extends object>(rows: T[]) => T[];
  submit: (event: SyntheticEvent<HTMLFormElement>) => Promise<void>;
  run: (action: string, id: string) => Promise<void>;
  product: Operations['products'][number] | undefined;
  user: Operations['users'][number] | undefined;
};
export const money = (n: number) =>
  new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(
    n,
  );
export const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
export function Rows({ heads, rows }: { heads: string[]; rows: ReactNode[][] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {heads.map((h) => (
            <TableHead key={h}>{h}</TableHead>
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
              <div className="empty">No hay registros en esta vista.</div>
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}
export function Field({
  label,
  name,
  type = 'text',
  defaultValue,
  required = true,
  ...rest
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string | number;
  required?: boolean;
  min?: string;
  step?: string;
  max?: string | number;
  maxLength?: number;
  pattern?: string;
  list?: string;
}) {
  return (
    <label>
      {label}
      <Input
        name={name}
        type={type}
        defaultValue={defaultValue}
        required={required}
        {...rest}
      />
    </label>
  );
}
export function Pick({
  label,
  name,
  values,
  defaultValue,
}: {
  label: string;
  name: string;
  values: (string | [string, string])[];
  defaultValue?: string;
}) {
  return (
    <label>
      {label}
      <NativeSelect name={name} required defaultValue={defaultValue ?? ''}>
        <NativeSelectOption value="" disabled>
          Seleccionar
        </NativeSelectOption>
        {values.map((v) => {
          const [id, text] = Array.isArray(v) ? v : [v, v];
          return (
            <NativeSelectOption key={id} value={id}>
              {text}
            </NativeSelectOption>
          );
        })}
      </NativeSelect>
    </label>
  );
}
export function DownloadRows({
  rows,
  label = 'Exportar CSV',
}: {
  rows: Record<string, unknown>[];
  label?: string;
}) {
  return (
    <Button
      variant="outline"
      disabled={!rows.length}
      onClick={() => {
        const url = URL.createObjectURL(
          new Blob([safeCsv(rows)], { type: 'text/csv;charset=utf-8' }),
        );
        const a = document.createElement('a');
        a.href = url;
        a.download = 'vegafact-registros.csv';
        a.click();
        URL.revokeObjectURL(url);
      }}
    >
      <Download size={16} />
      {label}
    </Button>
  );
}
