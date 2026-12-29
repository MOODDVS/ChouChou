/**
 * ELIMINARE UNA SEDE CHE HA DATI COLLEGATI — le regole (29/12/2026).
 *
 * Il modale di Super admin → Points de vente chiede cosa fare dei dati di
 * una sede prima di cancellarla. Qui si decide, senza database:
 *  - in che GRUPPO va ogni tabella (il super admin sceglie per gruppo,
 *    non per tabella: «Commandes et réservations», non `table_rounds`);
 *  - cosa propone il modale di partenza;
 *  - il PIANO che arriva alla funzione SQL `elimina_sede` (#108):
 *    { "tabella.colonna": "sposta" | "stacca" | "cancella" }.
 *
 * ⚠️ TRE TIPI DI TABELLE, come in `sedeRegole.ts`:
 *  - del MARCHIO (clienti, buoni, newsletter…): sono di tutto il ristorante.
 *    Non si chiede niente: vanno alla sede di arrivo, o restano senza sede
 *    se non ce n'e' una. MAI cancellate per la chiusura di un punto: un buono
 *    comprato a Ixelles si spende anche a Saint-Gilles.
 *  - della SEDE e MISTE: si chiede «sposta» o «cancella».
 *  - TECNICHE (le iscrizioni alle notifiche del telefono): si cancellano
 *    sempre, non hanno senso altrove.
 *
 * ⚠️ PERCHE' ORDINI E PRENOTAZIONI SONO UN GRUPPO SOLO. Le comande del
 * conto aperto (`table_rounds`) hanno `reservation_id ... on delete cascade`:
 * cancellare le prenotazioni tenendo gli ordini porterebbe via, in silenzio,
 * proprio le comande che si volevano tenere. Insieme o niente.
 *
 * Una tabella che qui non c'e' (nata dopo) finisce in «Autres données»,
 * proposta da spostare: nel dubbio si tiene.
 */

export type Azione = "sposta" | "cancella";
export type AzioneSql = "sposta" | "stacca" | "cancella";
export type Modo = "sposta" | "tutto";

export interface Gruppo {
  chiave: string;
  /** Il super admin sceglie (true) o la sorte e' fissa (false). */
  scelta: boolean;
  /** Proposta di partenza nel modo «sposta». */
  base: Azione;
  tabelle: readonly string[];
}

/** Gli unici gruppi in cui si sceglie, nell'ordine del modale. */
export const GRUPPI: readonly Gruppo[] = [
  { chiave: "attivita", scelta: true, base: "sposta", tabelle: ["orders", "reservations", "table_rounds", "table_payments", "print_tickets", "table_calls"] },
  { chiave: "equipe", scelta: true, base: "sposta", tabelle: ["team"] },
  { chiave: "ufficio", scelta: true, base: "sposta", tabelle: ["admin_notes", "admin_docs_meta"] },
  { chiave: "stampa", scelta: true, base: "sposta", tabelle: ["print_orders"] },
  { chiave: "menu", scelta: true, base: "cancella", tabelle: ["menu_items"] },
  { chiave: "sala", scelta: true, base: "cancella", tabelle: ["restaurant_tables"] },
  { chiave: "chiusure", scelta: true, base: "cancella", tabelle: ["service_closures", "service_closure_ranges", "zone_closures", "special_days"] },
  { chiave: "comunicazione", scelta: true, base: "cancella", tabelle: ["popups", "agenda_events"] },
  { chiave: "recensioni", scelta: true, base: "cancella", tabelle: ["google_reviews"] },
];

/** Del marchio: vanno alla sede di arrivo o restano senza sede. */
export const DEL_MARCHIO: readonly string[] = [
  "clients", "menu_categories", "lunch_menus", "set_menus", "coupons",
  "gift_cards", "gift_card_orders", "gift_card_redemptions",
  "newsletter_log", "newsletter_optout", "newsletter_schedule", "newsletter_credits",
  "page_views", "stripe_accounts",
];

/** Si cancellano sempre. */
export const TECNICHE: readonly string[] = ["push_subscriptions"];

/** Il gruppo delle tabelle sconosciute. */
export const ALTRO = "altro";

export interface Riga { tabella: string; colonna: string; n: number }

export type Destino =
  | { tipo: "gruppo"; chiave: string }
  | { tipo: "marchio" }
  | { tipo: "tecnica" };

export function destinoDi(tabella: string): Destino {
  if (DEL_MARCHIO.includes(tabella)) return { tipo: "marchio" };
  if (TECNICHE.includes(tabella)) return { tipo: "tecnica" };
  const g = GRUPPI.find((x) => x.tabelle.includes(tabella));
  return { tipo: "gruppo", chiave: g ? g.chiave : ALTRO };
}

export interface Riepilogo {
  /** Solo i gruppi con delle righe, nell'ordine di GRUPPI (Altro in fondo). */
  gruppi: { chiave: string; n: number; base: Azione }[];
  marchio: number;
  tecniche: number;
  totale: number;
}

/** Il conteggio della funzione `dati_di_sede`, messo nei gruppi del modale. */
export function riepiloga(righe: readonly Riga[]): Riepilogo {
  const conti = new Map<string, number>();
  let marchio = 0, tecniche = 0, totale = 0;
  for (const r of righe) {
    const n = Math.max(0, Math.trunc(Number(r.n) || 0));
    if (!n) continue;
    totale += n;
    const d = destinoDi(r.tabella);
    if (d.tipo === "marchio") marchio += n;
    else if (d.tipo === "tecnica") tecniche += n;
    else conti.set(d.chiave, (conti.get(d.chiave) ?? 0) + n);
  }
  const gruppi = GRUPPI.filter((g) => conti.has(g.chiave)).map((g) => ({ chiave: g.chiave, n: conti.get(g.chiave) ?? 0, base: g.base }));
  if (conti.has(ALTRO)) gruppi.push({ chiave: ALTRO, n: conti.get(ALTRO) ?? 0, base: "sposta" });
  return { gruppi, marchio, tecniche, totale };
}

/** Le chiavi dei gruppi in cui si sceglie (per validare cio' che arriva). */
export const CHIAVI_GRUPPI: readonly string[] = [...GRUPPI.map((g) => g.chiave), ALTRO];

/**
 * IL PIANO per `elimina_sede`, colonna per colonna.
 *
 * - modo «tutto»: ogni gruppo si cancella, il marchio resta senza sede.
 * - modo «sposta»: ogni gruppo come ha scelto il super admin (o la base),
 *   il marchio va alla sede di arrivo.
 * Una scelta sconosciuta vale la proposta di partenza: si rifiuta il dato
 * strano, non l'operazione.
 */
export function pianoPer(righe: readonly Riga[], modo: Modo, scelte: Record<string, unknown> = {}): Record<string, AzioneSql> {
  const piano: Record<string, AzioneSql> = {};
  for (const r of righe) {
    if (!(Number(r.n) > 0)) continue;
    const k = `${r.tabella}.${r.colonna}`;
    const d = destinoDi(r.tabella);
    if (d.tipo === "marchio") piano[k] = modo === "sposta" ? "sposta" : "stacca";
    else if (d.tipo === "tecnica") piano[k] = "cancella";
    else if (modo === "tutto") piano[k] = "cancella";
    else {
      const s = scelte[d.chiave];
      const base = d.chiave === ALTRO ? "sposta" : (GRUPPI.find((g) => g.chiave === d.chiave)?.base ?? "sposta");
      piano[k] = s === "sposta" || s === "cancella" ? s : base;
    }
  }
  return piano;
}

/** Il nome scritto per confermare «Tout supprimer»: senza badare a
 *  maiuscole, spazi doppi e accenti tolti per sbaglio. */
export function nomeConfermato(scritto: unknown, nome: string): boolean {
  const norma = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  const a = norma(String(scritto ?? ""));
  return a !== "" && a === norma(nome);
}

/** L'errore della funzione SQL, letto: `elimina_sede:conflitto:restaurant_tables`. */
export function leggiErrore(messaggio: string): { tipo: "conflitto" | "bloccata" | "scelta" | "verso" | "stacca" | "sede" | "migrazione" | "altro"; tabella?: string } {
  const m = /elimina_sede:(conflitto|bloccata|scelta|verso|stacca|sede)(?::([\w.,]+))?/.exec(messaggio);
  if (m) return { tipo: m[1] as "conflitto", tabella: m[2] };
  if (/function .*elimina_sede|could not find the function|dati_di_sede|PGRST202/i.test(messaggio)) return { tipo: "migrazione" };
  return { tipo: "altro" };
}

/** Il gruppo da nominare nell'errore (`orders` → «attivita»). */
export function gruppoDiTabella(tabella: string | undefined): string {
  const t = String(tabella ?? "").split(/[.,]/)[0];
  const d = destinoDi(t);
  return d.tipo === "gruppo" ? d.chiave : ALTRO;
}
