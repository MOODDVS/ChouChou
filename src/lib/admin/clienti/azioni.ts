/**
 * CAMBIARE UN CLIENTE, da qualunque pagina (1/1/2027, roadmap M12). Lo stesso
 * patto di prenotazioni e ordini: chi mostra i clienti si iscrive, chi ne
 * cambia uno chiama `clientiCambiati`.
 */
import { authFresh } from "../auth";
import { tr } from "./dati";

const ascoltatori = new Set<() => unknown>();

/** Si iscrive. La funzione puo' essere asincrona: chi cambia la aspetta. */
export function quandoClientiCambiano(fn: () => unknown): () => void {
  ascoltatori.add(fn);
  return () => { ascoltatori.delete(fn); };
}
export async function clientiCambiati(): Promise<void> {
  await Promise.allSettled([...ascoltatori].map(async (fn) => fn()));
}

/**
 * Salva un cliente (`id: null` = nuovo, o uno che finora esisteva solo negli
 * ordini: il server lo cerca per email e telefono). Rende l'id. Lancia col
 * messaggio del server, gia' nella lingua giusta.
 */
export async function salvaCliente(corpo: Record<string, unknown>): Promise<string | null> {
  const r = await fetch("/api/admin/clients", { method: "PATCH", headers: await authFresh(), body: JSON.stringify(corpo) });
  const j = (await r.json().catch(() => ({}))) as { error?: string; id?: string | null };
  if (!r.ok) throw new Error(j.error || tr("common.saveErr"));
  return j.id ?? null;
}
