'use client';
import type { Snapshot } from './use-vega-state';

export const addressListId = 'vf-client-addresses';

/** Datalist of client delivery addresses (main and additional) for address inputs. */
export function AddressSuggestions({ state }: { state: Pick<Snapshot, 'clients' | 'clientAddresses'> }) {
  return (
    <datalist id={addressListId}>
      {state.clients.filter((c) => c.address).map((c) => <option key={'main-' + (c.id || c.doc)} value={c.address}>{c.name} · principal</option>)}
      {state.clientAddresses.map((a) => <option key={a.id} value={a.address}>{(state.clients.find((c) => (c.id || c.doc) === a.client)?.name || a.client) + ' · ' + a.label}</option>)}
    </datalist>
  );
}
