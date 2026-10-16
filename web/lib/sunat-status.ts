// States ApiFact reports for documents, summaries and guides, shared by server and screens.
// ApiFact named SUNAT's verdicts BETA_* until October 2026; rows saved then keep those names.

const accepted = ['ACCEPTED', 'BETA_ACCEPTED'], observed = ['OBSERVED', 'BETA_OBSERVED'], rejected = ['REJECTED', 'BETA_REJECTED'];

/** SUNAT answered: accepted, accepted with observations or rejected. */
export const isFinalStatus = (s: string) => accepted.includes(s) || observed.includes(s) || rejected.includes(s);
/** Valid for SUNAT (accepted, with or without observations). */
export const isAcceptedStatus = (s: string) => accepted.includes(s) || observed.includes(s);
export const isRejectedStatus = (s: string) => rejected.includes(s);

/** Plain-language state. `environment` tells a beta acceptance apart from a real one. */
export function statusText(s: string, environment: 'beta' | 'production' = 'beta') {
  const where = s.startsWith('BETA_') || environment === 'beta' ? ' (beta)' : '';
  if (accepted.includes(s)) return `Aceptado por SUNAT${where}`;
  if (observed.includes(s)) return `Aceptado con observaciones${where}`;
  if (rejected.includes(s)) return `Rechazado por SUNAT${where}`;
  return ({
    CREATED: 'Registrado en ApiFact, sin enviar',
    SENDING: 'Enviando a SUNAT',
    PENDING: 'Enviado; SUNAT procesa el ticket',
    CHECKING: 'Consultando el ticket',
    UNKNOWN: 'Resultado incierto: consulta el estado',
    SUMMARY_RESERVED: 'En resumen diario',
    SUMMARY_CREATED: 'En resumen diario',
  } as Record<string, string>)[s] ?? s;
}

export const statusTone = (s: string) => (isAcceptedStatus(s) ? 'green' : isRejectedStatus(s) ? 'red' : s === 'CREATED' ? 'blue' : 'amber');

/** Catalog 09 reasons VegaFact issues: credit notes that annul an invoice or receipt in full. */
export const creditReasons: Record<string, string> = { '01': 'Anulación de la operación', '06': 'Devolución total' };
