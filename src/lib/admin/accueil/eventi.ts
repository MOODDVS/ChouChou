/**
 * GLI EVENTI DEL LOCALE (la festa del quartiere, il mercato…), in un posto
 * solo: li leggono la colonna «Jours spéciaux» e il suo modale.
 *
 * ⚠️ IL SERVER SALVA LA LISTA INTERA, non un evento. Per questo ogni modifica
 * la RILEGGE prima: con la copia presa all'apertura della pagina, due schermi
 * aperti si cancellavano gli eventi a vicenda — e se la prima lettura era
 * andata male (lista vuota), aggiungerne uno cancellava tutti gli altri.
 */
import { authFresh } from "../auth";

export interface EventoLocale { date: string; label: string; yearly: boolean }

let lista: EventoLocale[] = [];
let paese = "";
const ascoltatori = new Set<() => unknown>();

export const eventiLocali = (): EventoLocale[] => lista;
/** Il paese scelto in Réglages → Général: decide le feste del calendario. */
export const paeseEventi = (): string => paese;

/** Chiamata dopo ogni modifica riuscita. Rende la funzione per smettere. */
export function quandoEventiCambiano(fn: () => unknown): () => void {
  ascoltatori.add(fn);
  return () => ascoltatori.delete(fn);
}

export async function caricaEventi(): Promise<boolean> {
  try {
    const res = await fetch("/api/admin/events", { headers: await authFresh() });
    if (!res.ok) return false;
    const j = (await res.json()) as { events?: EventoLocale[]; paese?: string };
    lista = j.events ?? [];
    paese = j.paese ?? "";
    return true;
  } catch { return false; }
}

async function cambia(fai: (l: EventoLocale[]) => EventoLocale[]): Promise<boolean> {
  if (!(await caricaEventi())) return false;
  const nuova = fai([...lista]).sort((a, b) => (a.date < b.date ? -1 : 1));
  try {
    const res = await fetch("/api/admin/events", {
      method: "PUT", headers: await authFresh(), body: JSON.stringify({ events: nuova }),
    });
    if (!res.ok) return false;
  } catch { return false; }
  lista = nuova;
  for (const fn of ascoltatori) void fn();
  return true;
}

export const aggiungiEvento = (e: EventoLocale): Promise<boolean> => cambia((l) => [...l, e]);

/** Ne toglie UNO: due eventi uguali restano due. */
export const togliEvento = (e: EventoLocale): Promise<boolean> => cambia((l) => {
  const i = l.findIndex((x) => x.date === e.date && x.label === e.label && x.yearly === e.yearly);
  return i < 0 ? l : l.filter((_, k) => k !== i);
});
