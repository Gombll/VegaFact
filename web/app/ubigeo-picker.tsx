'use client';
import { useEffect, useId, useState } from 'react';
import { Input } from '@/components/ui/input';

type Ubigeo = { code: string; department: string; province: string; district: string };
const format = (u: Ubigeo) => `${u.district} - ${u.province} - ${u.department} (${u.code})`;

async function search(q: string): Promise<Ubigeo[]> {
  const response = await fetch('/api/ubigeos?q=' + encodeURIComponent(q));
  if (!response.ok) return [];
  return ((await response.json()) as { items: Ubigeo[] }).items;
}

/**
 * District (INEI ubigeo) chosen by name: type "miraflores lima", pick from the list. The code goes in a
 * hidden field named `name`; `onChange` receives it too (empty while nothing valid is chosen).
 */
export function UbigeoPicker({ name = 'ubigeo', label = 'Distrito (ubigeo)', defaultValue = '', required = false, disabled = false, onChange }: {
  name?: string; label?: string; defaultValue?: string; required?: boolean; disabled?: boolean; onChange?: (code: string) => void;
}) {
  const [code, setCode] = useState(defaultValue), [text, setText] = useState(''), [items, setItems] = useState<Ubigeo[]>([]);
  const id = useId();

  // Show the name of a stored code. Callers pass key={code} to start over with another one.
  useEffect(() => {
    if (!defaultValue) return;
    let live = true;
    void search(defaultValue).then((list) => { const u = list.find((x) => x.code === defaultValue); if (live && u) setText(format(u)); });
    return () => { live = false; };
  }, [defaultValue]);

  // Suggestions while typing (not once a district is chosen).
  useEffect(() => {
    if (text.trim().length < 3 || /\(\d{6}\)$/.test(text)) return;
    let live = true;
    const timer = setTimeout(() => { void search(text).then((list) => { if (live) setItems(list); }); }, 200);
    return () => { live = false; clearTimeout(timer); };
  }, [text]);

  const pick = (value: string) => {
    setText(value);
    const next = value.match(/\((\d{6})\)$/)?.[1] ?? '';
    setCode(next);
    onChange?.(next);
  };

  return (
    <label htmlFor={id} className="ubigeo-picker">
      {label}
      <Input id={id} list={id + '-list'} value={text} onChange={(e) => pick(e.target.value)} placeholder="Escribe el distrito, p. ej. Miraflores Lima"
        autoComplete="off" required={required && !code} disabled={disabled} aria-describedby={id + '-hint'} />
      <datalist id={id + '-list'}>{items.map((u) => <option key={u.code} value={format(u)}>{format(u)}</option>)}</datalist>
      <input type="hidden" name={name} value={code} />
      <small id={id + '-hint'}>{code ? `Ubigeo ${code}` : text ? 'Elige un distrito de la lista.' : 'Necesario para las guías de remisión.'}</small>
    </label>
  );
}
