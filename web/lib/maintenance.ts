// Technical work on cylinders: checklists, result validation and due-date alerts.
// Shared by the server (authoritative validation) and the interface (forms, alerts).

export const workTypes = [
  'Inspección visual',
  'Prueba hidrostática',
  'Prueba de válvulas',
  'Prueba de fugas',
  'Reparación',
  'Recarga',
] as const;
export type WorkType = (typeof workTypes)[number];

export const checkResults = ['Conforme', 'No conforme', 'No aplica'] as const;
export type CheckResult = (typeof checkResults)[number];
export type Check = { item: string; result: CheckResult };

/** Disposition of a rejected cylinder: kept for repair or permanently withdrawn. */
export const rejectDispositions = ['Reparar', 'Retirar de servicio'] as const;
export type RejectDisposition = (typeof rejectDispositions)[number];

export const checklists: Record<WorkType, readonly string[]> = {
  'Inspección visual': [
    'Superficie sin corrosión, abolladuras ni quemaduras',
    'Marcado de fabricación y prueba legible',
    'Collarín, base y cuello en buen estado',
    'Color e identificación del gas correctos',
  ],
  'Prueba hidrostática': [
    'Inspección visual previa conforme',
    'Presión de prueba alcanzada y sostenida',
    'Expansión permanente dentro del límite',
    'Secado interior y marcado de la nueva fecha',
  ],
  'Prueba de válvulas': [
    'Apertura y cierre sin esfuerzo anormal',
    'Rosca y empaque sin daños',
    'Dispositivo de alivio operativo',
    'Vástago hermético',
  ],
  'Prueba de fugas': [
    'Cuerpo de la válvula sin fugas',
    'Unión válvula–cilindro sin fugas',
    'Dispositivo de alivio sin fugas',
  ],
  Reparación: [
    'Trabajo de reparación completado',
    'Prueba de funcionamiento posterior conforme',
  ],
  Recarga: [
    'Inspección previa al llenado conforme',
    'Válvula hermética tras el llenado',
    'Presión o peso final dentro de lo especificado',
  ],
};

/** Maximum permanent expansion, as a percentage of total expansion, for an approved hydrostatic test. */
export const maxPermanentExpansion = 10;

/** Cylinder states from which technical work can be scheduled. */
export const serviceableStates = [
  'Disponible',
  'Vacía',
  'En inspección',
  'En mantenimiento',
  'En recarga',
  'Dañada',
];

export type ResultInput = {
  type: WorkType;
  result: 'Aprobado' | 'Rechazado';
  checks: Check[];
  testPressure?: number;
  permanentExpansion?: number;
};

/** Returns the reason a technical result is inconsistent, or null when it can be recorded. */
export function resultProblem(input: ResultInput): string | null {
  const expected = checklists[input.type];
  if (
    input.checks.length !== expected.length ||
    input.checks.some((c, i) => c.item !== expected[i] || !checkResults.includes(c.result))
  )
    return 'Completa cada punto de la lista de verificación.';
  const failed = input.checks.some((c) => c.result === 'No conforme');
  if (input.result === 'Aprobado' && failed)
    return 'No puedes aprobar un trabajo con puntos no conformes.';
  if (input.result === 'Rechazado' && !failed)
    return 'Marca como no conforme el punto que motiva el rechazo.';
  if (input.type === 'Prueba hidrostática') {
    if (!input.testPressure || input.testPressure <= 0)
      return 'Registra la presión de prueba aplicada.';
    const expansion = input.permanentExpansion;
    if (expansion === undefined || expansion < 0 || expansion > 100)
      return 'Registra la expansión permanente entre 0 y 100 %.';
    if (input.result === 'Aprobado' && expansion > maxPermanentExpansion)
      return `La expansión permanente supera el ${maxPermanentExpansion} %; la botella no puede aprobarse.`;
  }
  return null;
}

/** State a cylinder takes once its technical work is closed. */
export function stateAfterWork(
  type: WorkType,
  result: 'Aprobado' | 'Rechazado',
  disposition?: RejectDisposition,
) {
  if (result === 'Rechazado')
    return disposition === 'Retirar de servicio' ? 'Retirada de servicio' : 'Dañada';
  return type === 'Recarga' ? 'Disponible' : 'Vacía';
}

const addDays = (day: string, days: number) => {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000);

export const overdueText = (count: number) => `${count} ${count === 1 ? 'vencida' : 'vencidas'}`;

type Dated = { id: string; state: string; date: string; nextInspection?: string };
export type DueItem<T> = { bottle: T; kind: 'Prueba hidrostática' | 'Inspección periódica'; due: string; days: number };

/** Hydrostatic tests and periodic inspections that are overdue or due within `window` days. */
export function inspectionAlerts<T extends Dated>(bottles: T[], today: string, window = 30) {
  const limit = addDays(today, window);
  const items: DueItem<T>[] = [];
  for (const bottle of bottles) {
    if (bottle.state === 'Retirada de servicio') continue;
    if (bottle.date && bottle.date <= limit)
      items.push({ bottle, kind: 'Prueba hidrostática', due: bottle.date, days: daysBetween(today, bottle.date) });
    if (bottle.nextInspection && bottle.nextInspection <= limit)
      items.push({ bottle, kind: 'Inspección periódica', due: bottle.nextInspection, days: daysBetween(today, bottle.nextInspection) });
  }
  items.sort((a, b) => a.due.localeCompare(b.due) || a.bottle.id.localeCompare(b.bottle.id));
  return {
    items,
    overdue: items.filter((x) => x.days < 0),
    upcoming: items.filter((x) => x.days >= 0),
  };
}

/** Roles that work with cylinders: may read technical documents and print QR labels. */
export const technicalRoles = ['Administrador', 'Técnico', 'Almacenero', 'Contador'];
