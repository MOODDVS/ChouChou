/**
 * LA SQUADRA a cui si puo' assegnare una nota, letta una volta e tenuta.
 *
 * ⚠️ `team` e' una RUBRICA: dentro ci sono anche fornitori, tecnici e
 * consulenti. Il filtro e' `assegnabili()`, la stessa regola che applica il
 * server quando salva e quando manda l'email: se qui ne uscisse uno in piu',
 * il salvataggio lo rifiuterebbe in silenzio.
 */
import { authFresh } from "../auth";
import { assegnabili } from "../teamRegole";

export interface Persona { id: string; name: string; foto: string }

let lista: Persona[] = [];
let lettura: Promise<void> | null = null;

/** Chi e' arrivato finora (vuota prima di `leggiSquadra`). */
export const squadra = (): Persona[] => lista;

export function leggiSquadra(): Promise<void> {
  return (lettura ??= leggi());
}

async function leggi(): Promise<void> {
  try {
    const res = await fetch("/api/admin/team", { headers: await authFresh() });
    if (!res.ok) throw new Error();
    const j = (await res.json()) as { team?: unknown[]; rows?: unknown[]; people?: unknown[] };
    const righe = (j.team ?? j.rows ?? j.people ?? []) as { id: string; name: string; photo_url?: string }[];
    lista = assegnabili(righe).map((p) => ({ id: String(p.id), name: String(p.name), foto: String(p.photo_url ?? "") }));
  } catch {
    // Niente rubrica: la finestra mostra la via d'uscita, e alla prossima
    // apertura si riprova.
    lettura = null;
  }
}
