/**
 * I CLIENTI NEL BROWSER (1/1/2027, roadmap M12): il tipo, e quello che serve
 * sapere del sito. Li usano la pagina Clienti e i suoi modali.
 */
import { LINGUE_WIDGET } from "../../reservationI18n";
import { importoDa } from "../../soldi";
import { authFresh } from "../auth";
import { LANG, LOC, tr } from "../lingua";

export { LANG, LOC, tr };

/** Un cliente, come lo rende `GET /api/admin/clients`. */
export type Cliente = {
  id: string | null;
  name: string;
  email: string;
  phone: string;
  orders: number;
  reservations: number;
  noshows: number;
  photo_url?: string | null;
  blocked?: boolean;
  newsletter_optout?: boolean;
  lang?: string | null;
  total_cents: number;
  last_order: string | null;
  first_activity: string | null;
  manual: boolean;
  key?: string;
};

/** I soldi scritti: la riga sta in `lib/soldi.ts`, una per tutto il pannello. */
export const euro = (cents: number): string => importoDa(cents, LOC);

export const LINGUE_MAP = new Map<string, (typeof LINGUE_WIDGET)[number]>(LINGUE_WIDGET.map((l) => [l.code, l]));

/** «Nuovo»: arrivato da meno di due settimane (solo tempo: resta nuovo anche
 *  se nel frattempo riordina). */
export const eNuovo = (c: Cliente): boolean =>
  !!c.first_activity && Date.now() - Date.parse(c.first_activity) < 14 * 86400000;

/** Le iniziali per l'avatar senza foto. */
export function iniziali(nome: string): string {
  const parti = nome.trim().split(/\s+/).filter(Boolean);
  return ((parti[0]?.[0] ?? "") + (parti[1]?.[0] ?? "")).toUpperCase() || "?";
}

export interface Preferenze {
  /** Il modulo Commandes e' acceso, e chi guarda lo puo' vedere. */
  ordini: boolean;
  /** Le lingue pubbliche attive del sito. */
  lingue: string[];
}
let preferenze: Promise<Preferenze> | null = null;

/** Letta una volta per pagina. Se non si riesce: tutto acceso, FR + EN. */
export function leggiPreferenze(): Promise<Preferenze> {
  return (preferenze ??= (async () => {
    const p: Preferenze = { ordini: true, lingue: ["fr", "en"] };
    try {
      const r = await fetch("/api/admin/pages", { headers: await authFresh() });
      if (!r.ok) { preferenze = null; return p; }
      const j = (await r.json()) as { hidden?: unknown; publicLangs?: unknown };
      if (Array.isArray(j.hidden)) p.ordini = !j.hidden.map(String).includes("orders");
      if (Array.isArray(j.publicLangs) && j.publicLangs.length) p.lingue = j.publicLangs.map(String);
    } catch { preferenze = null; }
    return p;
  })());
}
