'use client';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Eraser, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { exportArea, isSignature } from '@/lib/signature';
import type { Stroke } from '@/lib/signature';

const ink = '#0f172a',
  lineWidth = 2.4,
  padHeight = 190;

function drawStrokes(context: CanvasRenderingContext2D, strokes: Stroke[]) {
  context.strokeStyle = ink;
  context.fillStyle = ink;
  context.lineWidth = lineWidth;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const stroke of strokes) {
    if (stroke.length === 1) {
      context.beginPath();
      context.arc(stroke[0].x, stroke[0].y, lineWidth / 2, 0, Math.PI * 2);
      context.fill();
      continue;
    }
    // Quadratic curves through midpoints give smooth lines from sampled pointer positions.
    context.beginPath();
    context.moveTo(stroke[0].x, stroke[0].y);
    for (let i = 1; i < stroke.length - 1; i++) {
      const mid = { x: (stroke[i].x + stroke[i + 1].x) / 2, y: (stroke[i].y + stroke[i + 1].y) / 2 };
      context.quadraticCurveTo(stroke[i].x, stroke[i].y, mid.x, mid.y);
    }
    const last = stroke[stroke.length - 1];
    context.lineTo(last.x, last.y);
    context.stroke();
  }
}

/** Cropped PNG (white background) of the strokes, as a data URL. */
function exportPng(strokes: Stroke[]) {
  const area = exportArea(strokes);
  if (!area) return null;
  const canvas = document.createElement('canvas');
  canvas.width = area.pixelWidth;
  canvas.height = area.pixelHeight;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.scale(area.scale, area.scale);
  context.translate(-area.left, -area.top);
  drawStrokes(context, strokes);
  return canvas.toDataURL('image/png');
}

/**
 * Signature captured with finger, stylus or mouse. Reports a PNG data URL once the ink is long
 * enough to be a signature, or null when empty.
 */
export function SignaturePad({ onChange, disabled = false }: { onChange: (png: string | null) => void; disabled?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    strokes = useRef<Stroke[]>([]),
    active = useRef<number | null>(null);
  const [count, setCount] = useState(0),
    [valid, setValid] = useState(false);

  const redraw = () => {
    const element = canvas.current;
    if (!element) return;
    const ratio = window.devicePixelRatio || 1,
      width = element.clientWidth;
    if (element.width !== Math.round(width * ratio) || element.height !== Math.round(padHeight * ratio)) {
      element.width = Math.round(width * ratio);
      element.height = Math.round(padHeight * ratio);
    }
    const context = element.getContext('2d')!;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, padHeight);
    drawStrokes(context, strokes.current);
  };
  const publish = () => {
    const ok = isSignature(strokes.current);
    setCount(strokes.current.length);
    setValid(ok);
    onChange(ok ? exportPng(strokes.current) : null);
  };

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(() => redraw());
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const point = (event: PointerEvent | ReactPointerEvent<HTMLCanvasElement>) => {
    const box = canvas.current!.getBoundingClientRect();
    return { x: Math.round((event.clientX - box.left) * 10) / 10, y: Math.round((event.clientY - box.top) * 10) / 10 };
  };
  const down = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled || active.current !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current = event.pointerId;
    strokes.current = [...strokes.current, [point(event)]];
    redraw();
  };
  const move = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (active.current !== event.pointerId) return;
    const stroke = strokes.current[strokes.current.length - 1];
    for (const sample of event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent]) stroke.push(point(sample));
    redraw();
  };
  const up = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (active.current !== event.pointerId) return;
    active.current = null;
    publish();
  };
  const undo = () => {
    strokes.current = strokes.current.slice(0, -1);
    redraw();
    publish();
  };
  const clear = () => {
    strokes.current = [];
    redraw();
    publish();
  };

  return (
    <div className="signature-pad" data-disabled={disabled || undefined}>
      <canvas
        ref={canvas}
        className="signature-pad__canvas"
        style={{ height: padHeight }}
        // Drawing has no keyboard equivalent; the status text announces the state and the form offers an attached image instead.
        aria-hidden="true"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
      <span className="signature-pad__line" aria-hidden="true">
        Firma de quien recibe
      </span>
      <div className="signature-pad__actions">
        <span className="signature-pad__status" aria-live="polite">
          {valid ? 'Firma lista.' : count ? 'Sigue firmando: el trazo es muy corto.' : 'Firma con el dedo, un lápiz o el mouse.'}
        </span>
        <Button type="button" variant="outline" size="sm" disabled={disabled || !count} onClick={undo}>
          <Undo2 size={14} aria-hidden="true" />
          Deshacer
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={disabled || !count} onClick={clear}>
          <Eraser size={14} aria-hidden="true" />
          Borrar
        </Button>
      </div>
    </div>
  );
}
