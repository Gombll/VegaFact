// Geometry of signatures drawn on screen: validity and the exported image area.
export type Point = { x: number; y: number };
export type Stroke = Point[];

/** Minimum total ink length, in CSS pixels, for strokes to count as a signature rather than a stray tap. */
export const minimumInk = 60;

export function inkLength(strokes: Stroke[]) {
  let total = 0;
  for (const stroke of strokes)
    for (let i = 1; i < stroke.length; i++) total += Math.hypot(stroke[i].x - stroke[i - 1].x, stroke[i].y - stroke[i - 1].y);
  return total;
}

export const isSignature = (strokes: Stroke[]) => inkLength(strokes) >= minimumInk;

/**
 * Area to export: the strokes' bounding box plus padding, and the scale that keeps the image at most
 * `maxWidth` × `maxHeight` pixels (never upscaled beyond `density`).
 */
export function exportArea(strokes: Stroke[], { padding = 12, density = 2, maxWidth = 1200, maxHeight = 600 } = {}) {
  const points = strokes.flat();
  if (!points.length) return null;
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const left = Math.min(...xs) - padding,
    top = Math.min(...ys) - padding,
    width = Math.max(...xs) + padding - left,
    height = Math.max(...ys) + padding - top;
  const scale = Math.min(density, maxWidth / width, maxHeight / height);
  return { left, top, width, height, scale, pixelWidth: Math.max(1, Math.round(width * scale)), pixelHeight: Math.max(1, Math.round(height * scale)) };
}
