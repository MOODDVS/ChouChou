/**
 * CAMBIARE UN ORDINE, da qualunque pagina (1/1/2027, roadmap M12). Lo stesso
 * patto delle prenotazioni (`resa/azioni.ts`): chi mostra gli ordini si
 * iscrive, chi ne cambia uno chiama `ordiniCambiati` e puo' aspettare che la
 * lista sia aggiornata.
 */
import { authFresh } from "../auth";
import { avvisa } from "../toast";
import { tr } from "./dati";

const ascoltatori = new Set<() => unknown>();

/** Si iscrive. La funzione puo' essere asincrona: chi cambia la aspetta. */
export function quandoOrdiniCambiano(fn: () => unknown): () => void {
  ascoltatori.add(fn);
  return () => { ascoltatori.delete(fn); };
}
export async function ordiniCambiati(): Promise<void> {
  await Promise.allSettled([...ascoltatori].map(async (fn) => fn()));
}

/** PATCH di un ordine. Lancia col messaggio del server, gia' nella lingua giusta. */
export async function correggiOrdine(corpo: Record<string, unknown>): Promise<void> {
  const r = await fetch("/api/admin/orders", { method: "PATCH", headers: await authFresh(), body: JSON.stringify(corpo) });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(j.error || tr("ord.errShort"));
}

/**
 * Dichiara incassato al banco il supplemento di un ordine.
 *
 * ⚠️ Sta dicendo che del denaro e' entrato, e il motore ci crede: non c'e'
 * nessun incasso Stripe a confermarlo. Per questo il metodo e' obbligatorio, e
 * il server rifiuta se non c'era niente da incassare (due tocchi ravvicinati
 * non incassano due volte).
 */
export async function incassaSupplemento(id: string, metodo: "cash" | "card"): Promise<boolean> {
  try {
    await correggiOrdine({ id, supplement: metodo });
    avvisa(tr("ord.orderPaid"), { durata: 3500 });
    await ordiniCambiati();
    return true;
  } catch (e) {
    avvisa(e instanceof Error ? e.message : tr("ord.errShort"), { errore: true, durata: 3500 });
    return false;
  }
}
