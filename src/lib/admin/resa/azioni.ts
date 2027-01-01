/**
 * CAMBIARE UNA PRENOTAZIONE, da qualunque pagina (1/1/2027, roadmap M12).
 *
 * Chi mostra le prenotazioni si iscrive con `quandoPrenotazioniCambiano`; chi
 * ne cambia una (un modale, il menu degli stati) chiama `prenotazioniCambiate`
 * e ASPETTA: il modale si chiude quando la lista dietro e' gia' aggiornata.
 * Chiuso subito, lasciava la lista ferma per un attimo e sembrava che non
 * fosse successo niente.
 */
import { authFresh } from "../auth";
import { avvisa } from "../toast";
import { dimenticaGiorni, tr } from "./dati";

const ascoltatori = new Set<() => unknown>();

/** Si iscrive. La funzione puo' essere asincrona: chi cambia la aspetta. */
export function quandoPrenotazioniCambiano(fn: () => unknown): () => void {
  ascoltatori.add(fn);
  return () => { ascoltatori.delete(fn); };
}
export async function prenotazioniCambiate(): Promise<void> {
  dimenticaGiorni();
  await Promise.allSettled([...ascoltatori].map(async (fn) => fn()));
}

/** PATCH di una prenotazione. Lancia se il server dice no. */
export async function correggiPrenotazione(corpo: Record<string, unknown>): Promise<void> {
  const res = await fetch("/api/admin/reservations", { method: "PATCH", headers: await authFresh(), body: JSON.stringify(corpo) });
  if (!res.ok) throw new Error(String(res.status));
}

export async function cambiaStato(id: string, status: string, reason?: string, notify?: boolean): Promise<void> {
  try {
    await correggiPrenotazione({ id, status, ...(reason ? { reason } : {}), ...(notify ? { notify: true } : {}) });
    await prenotazioniCambiate();
  } catch {
    avvisa(tr("us.editErr"), { errore: true });
  }
}

/** Eliminazione DEFINITIVA (riga rimossa, niente email). POST con
 *  X-Method-Override: il WAF di Hostinger blocca i DELETE dai telefoni. */
export async function eliminaPrenotazione(id: string): Promise<void> {
  try {
    const res = await fetch("/api/admin/reservations?id=" + encodeURIComponent(id), {
      method: "POST",
      headers: await authFresh({ "X-Method-Override": "DELETE" }),
    });
    if (!res.ok) throw new Error(String(res.status));
    avvisa(tr("res.resaDeleted"));
    await prenotazioniCambiate();
  } catch {
    avvisa(tr("us.delErr"), { errore: true });
  }
}
