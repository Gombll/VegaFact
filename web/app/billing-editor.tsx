'use client';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
import type { Product } from '@/lib/operations';
export function BillingEditor({
  products,
  tax,
  quote = false,
}: {
  products: Product[];
  tax: number;
  quote?: boolean;
}) {
  const formId = useId();
  const [lines, setLines] = useState([
    {
      key: 1,
      product: '',
      description: '',
      quantity: 1,
      price: 0,
      discount: 0,
    },
  ]);
  const [taxRate, setTaxRate] = useState(tax);
  // The payment method only matters for cash sales.
  const [condition, setCondition] = useState('Crédito');
  const total =
    lines.reduce(
      (s, l) =>
        s +
        Math.max(
          0,
          Math.round(l.quantity * l.price * 100) - Math.round(l.discount * 100),
        ),
      0,
    ) / 100;
  return (
    <div className="billing-editor">
      <input type="hidden" name="items" value={JSON.stringify(lines)} />
      <input type="hidden" name="taxRate" value={taxRate} />
      {lines.map((line, index) => (
        <div className="billing-line" key={line.key}>
          <label htmlFor={formId + '-' + line.key + '-0'}>
            Producto / servicio
            <NativeSelect
              id={formId + '-' + line.key + '-0'}
              value={line.product}
              onChange={(e) => {
                const p = products.find((p) => p.id === e.target.value);
                setLines(
                  lines.map((l) =>
                    l.key === line.key
                      ? {
                          ...l,
                          product: p?.id || '',
                          description: p?.name || '',
                          price: p?.price || 0,
                        }
                      : l,
                  ),
                );
              }}
            >
              <NativeSelectOption value="">Concepto libre</NativeSelectOption>
              {products.map((p) => (
                <NativeSelectOption key={p.id} value={p.id}>
                  {p.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <label htmlFor={formId + '-' + line.key + '-1'}>
            Descripción
            <Input
              id={formId + '-' + line.key + '-1'}
              required
              value={line.description}
              onChange={(e) =>
                setLines(
                  lines.map((l) =>
                    l.key === line.key
                      ? { ...l, description: e.target.value }
                      : l,
                  ),
                )
              }
            />
          </label>
          <label htmlFor={formId + '-' + line.key + '-2'}>
            Cantidad
            <Input
              id={formId + '-' + line.key + '-2'}
              required
              type="number"
              min="0.001"
              step="0.001"
              value={line.quantity}
              onChange={(e) =>
                setLines(
                  lines.map((l) =>
                    l.key === line.key
                      ? { ...l, quantity: Number(e.target.value) }
                      : l,
                  ),
                )
              }
            />
          </label>
          <label htmlFor={formId + '-' + line.key + '-3'}>
            Precio sin impuesto
            <Input
              id={formId + '-' + line.key + '-3'}
              required
              type="number"
              min="0"
              step="0.01"
              value={line.price}
              onChange={(e) =>
                setLines(
                  lines.map((l) =>
                    l.key === line.key
                      ? { ...l, price: Number(e.target.value) }
                      : l,
                  ),
                )
              }
            />
          </label>
          <label htmlFor={formId + '-' + line.key + '-4'}>
            Descuento (S/)
            <Input
              id={formId + '-' + line.key + '-4'}
              required
              type="number"
              min="0"
              step="0.01"
              value={line.discount}
              onChange={(e) =>
                setLines(
                  lines.map((l) =>
                    l.key === line.key
                      ? { ...l, discount: Number(e.target.value) }
                      : l,
                  ),
                )
              }
            />
          </label>
          <Button
            type="button"
            variant="ghost"
            disabled={lines.length === 1}
            onClick={() => setLines(lines.filter((l) => l.key !== line.key))}
            aria-label={`Quitar partida ${index + 1}`}
          >
            Quitar
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() =>
          setLines([
            ...lines,
            {
              key: Math.max(...lines.map((l) => l.key)) + 1,
              product: '',
              description: '',
              quantity: 1,
              price: 0,
              discount: 0,
            },
          ])
        }
      >
        Añadir partida
      </Button>
      <div className="billing-totals">
        <label htmlFor={formId + '-5'}>
          Impuesto (%)
          <Input
            id={formId + '-5'}
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={taxRate}
            onChange={(e) => setTaxRate(Number(e.target.value))}
          />
        </label>
        <p>Subtotal: S/ {total.toFixed(2)}</p>
        <strong>
          Total: S/ {(total + Math.round(total * taxRate) / 100).toFixed(2)}
        </strong>
      </div>
      {!quote && (
        <div className="record-form">
          <label htmlFor={formId + '-6'}>
            Condición de pago
            <NativeSelect id={formId + '-6'} name="condition" value={condition} onChange={(e) => setCondition(e.target.value)}>
              <NativeSelectOption>Crédito</NativeSelectOption>
              <NativeSelectOption>Contado</NativeSelectOption>
            </NativeSelect>
          </label>
          {condition === 'Contado' ? <label htmlFor={formId + '-7'}>
            Medio de pago
            <NativeSelect id={formId + '-7'} name="method">
              <NativeSelectOption>Efectivo</NativeSelectOption>
              <NativeSelectOption>Transferencia</NativeSelectOption>
              <NativeSelectOption>Tarjeta</NativeSelectOption>
              <NativeSelectOption>Yape / Plin</NativeSelectOption>
            </NativeSelect>
          </label> : <input type="hidden" name="method" value="Efectivo" />}
        </div>
      )}
      <p className="info-note">
        El servidor calcula los importes. Las ventas descuentan existencias; las
        cotizaciones no modifican stock. La factura o boleta electrónica se emite
        después, en Ventas → Comprobantes electrónicos.
      </p>
    </div>
  );
}
