/**
 * Normalizes scanned or typed text into a bottle code (labels encode only the code, stored
 * uppercase with at most 60 characters), or null when it cannot be one.
 */
export function scannedBottleCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  // oxlint-disable-next-line no-control-regex
  return code.length > 0 && code.length <= 60 && !/[\u0000-\u001f\u007f]/.test(code) ? code : null;
}

/** URL of the printable QR label sheet for these bottle codes (one label each, at most 240). */
export const labelsUrl = (ids: string[]) =>
  '/api/bottles/labels?' + new URLSearchParams(ids.map((id) => ['id', id])).toString();
