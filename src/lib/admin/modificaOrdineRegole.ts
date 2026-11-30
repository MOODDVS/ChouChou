/**
 * TOGLIERE QUALCOSA DA UN ORDINE GIA' FATTO, dal palmare — le regole, pure.
 * (23/10/2026, Enzo: «sugli ordini fatti ci deve essere un edit».)
 *
 * Cosa si puo' fare, e perche' cosi':
 *  - TOGLIERE (− su una riga, fino a zero): si cambia l'ordine stesso;
 *  - AGGIUNGERE (+ oltre la quantita' di partenza, o un piatto nuovo da
 *    «Commander») diventa un ordine NUOVO: cosi' il ticket della cucina porta
 *    SOLO i piatti in piu'. Aumentare la quantita' di un ordine gia'
 *    stampato non farebbe uscire nessun ticket, e la cucina non lo saprebbe
 *    mai. `dividiModifica` separa le due cose (Enzo, 23/10/2026: «perche'
 *    non si puo' aggiungere?»).
 *  - ⚠️ Un piatto tolto NON si stampa: la cucina va avvisata a voce (la
 *    scheda lo dice).
 *  - Solo un ordine DA INCASSARE (`pending` + `onsite`): uno pagato ha dei
 *    soldi dietro, e quello lo fa Commandes (rimborsi, differenze).
 *  - Tutto a zero = l'ordine si annulla.
 *
 * ⚠️ Nessun import: si prova in vitest e la usa anche il server.
 */

export interface VoceItems {
  id?: unknown;
  variant?: unknown;
  /** Il supplemento del cameriere, per pezzo, gia' dentro `price_cents`. */
  extra_cents?: unknown;
  /** Offerto dalla casa (30/11/2026): `price_cents` 0, il prezzo della carta
   *  in `listino_cents`. */
  offerto?: unknown;
  listino_cents?: unknown;
  notes?: unknown;
  name?: unknown;
  base_name?: unknown;
  variant_label?: unknown;
  qty?: unknown;
  price_cents?: unknown;
}

export interface RigaModificabile {
  /** La posizione nella lista `items` dell'ordine: e' cosi' che si indica. */
  i: number;
  qty: number;
  nome: string;
  variante: string | null;
  prezzo: number;
}

const qtyDi = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));

/** Le righe vere dell'ordine (non la nota, non le righe a zero), con il loro indice. */
export function righeModificabili(items: VoceItems[] | null | undefined): RigaModificabile[] {
  return (items ?? []).flatMap((it, i) => {
    if (!it || String(it.id ?? "") === "note" || qtyDi(it.qty) <= 0) return [];
    return [{
      i,
      qty: qtyDi(it.qty),
      nome: String(it.base_name ?? it.name ?? "").trim(),
      variante: String(it.variant_label ?? "").trim() || null,
      prezzo: Math.max(0, Math.round(Number(it.price_cents) || 0)),
    }];
  });
}

/** Si puo' toccare dal palmare? Solo da incassare. */
export function ordineModificabile(o: { status?: unknown; payment_method?: unknown }): boolean {
  return o.status === "pending" && o.payment_method === "onsite";
}

/**
 * Applica le quantita' nuove (`{ indice: qty }`). `null` = richiesta non
 * valida (indice che non e' una riga vera, quantita' piu' alta di quella di
 * partenza o non intera). Le righe a zero spariscono; nota e righe speciali
 * restano. `vuoto` = non resta nessun piatto: l'ordine va annullato.
 */
export function applicaTogli(
  items: VoceItems[] | null | undefined,
  nuove: unknown,
): { items: VoceItems[]; totale: number; vuoto: boolean; cambiato: boolean; tolte: VoceItems[] } | null {
  if (!nuove || typeof nuove !== "object" || Array.isArray(nuove)) return null;
  const lista = items ?? [];
  const vere = new Map(righeModificabili(lista).map((r) => [r.i, r]));
  const chieste = new Map<number, number>();
  for (const [k, v] of Object.entries(nuove as Record<string, unknown>)) {
    const i = Number(k);
    const q = Number(v);
    const r = vere.get(i);
    if (!r || !Number.isInteger(q) || q < 0 || q > r.qty) return null;
    chieste.set(i, q);
  }
  let cambiato = false;
  const fuori: VoceItems[] = [];
  // Le righe TOLTE, con la quantita' tolta: il ticket d'annullo della cucina.
  const tolte: VoceItems[] = [];
  lista.forEach((it, i) => {
    if (!vere.has(i)) { fuori.push(it); return; }
    const prima = (vere.get(i) as RigaModificabile).qty;
    const q = chieste.has(i) ? (chieste.get(i) as number) : prima;
    if (q !== prima) cambiato = true;
    if (q > 0) fuori.push({ ...it, qty: q });
    if (q < prima) tolte.push({ ...it, qty: prima - q });
  });
  const rimaste = righeModificabili(fuori);
  return {
    items: fuori,
    tolte,
    totale: rimaste.reduce((t, r) => t + r.prezzo * r.qty, 0),
    vuoto: rimaste.length === 0,
    cambiato,
  };
}

/** Il massimo di una riga dal palmare: un errore di dito non ordina 500 pizze. */
export const MAX_QTY_RIGA = 50;

/**
 * IL SUPPLEMENTO DEL CAMERIERE (Enzo, 12/11/2026; dal 30/11/2026 un − / + che
 * sale di 1 € a tocco) nel riepilogo del palmare — una margherita col
 * prosciutto e' 2 € in piu'.
 * Per PEZZO, in centesimi, e finisce dentro `price_cents` della riga (conto,
 * totale, stampa e Stripe non cambiano). Dal browser arriva un numero: qui
 * diventa un intero fra 0 e `EXTRA_MAX`, e qualunque altra cosa vale 0.
 */
export const EXTRA_MAX = 2000;
export function extraDi(v: unknown): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, EXTRA_MAX) : 0;
}

/**
 * DI QUANTO SALE IL SUPPLEMENTO A OGNI «+» (Enzo, 30/11/2026): lo sceglie il
 * cameriere nel menu della sua pillola — 0,25 €, 0,50 €, 1 € o 2 €. Come la
 * lingua, sta in un cookie DEL TELEFONO. Nessun cookie o un valore che non e'
 * fra questi → 1 €, com'era.
 */
export const COOKIE_PASSO_EXTRA = "mdd_palmare_passo";
export const PASSI_EXTRA = [25, 50, 100, 200] as const;
export function passoExtra(v: unknown): number {
  const n = Math.round(Number(v));
  return (PASSI_EXTRA as readonly number[]).includes(n) ? n : 100;
}
/** Il passo letto dall'header `Cookie`. */
export function passoDalCookie(header: string | null | undefined): number {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE_PASSO_EXTRA}=([^;]*)`).exec(String(header ?? ""));
  return passoExtra(m ? decodeURIComponent(m[1]) : "");
}

/**
 * I PREZZI DI UNA RIGA DEL PALMARE (30/11/2026): il prezzo della carta, il
 * supplemento del cameriere e «Offerto».
 *  - normale: `price_cents` = carta + supplemento, `extra_cents` se c'e';
 *  - OFFERTO: `price_cents` 0 (il totale, Stripe e la cassa non lo contano),
 *    `offerto: true` e il prezzo della carta in `listino_cents`, cosi'
 *    l'addizione stampata lo dice («offert −12,00») invece di un 0,00 muto.
 *    ⚠️ Un piatto offerto non ha supplemento: si regala il piatto intero.
 */
export function prezziRiga(listino: number, extraGrezzo: unknown, offertoGrezzo: unknown): Record<string, unknown> {
  const base = Math.max(0, Math.round(Number(listino) || 0));
  if (offertoGrezzo === true) return { price_cents: 0, offerto: true, listino_cents: base };
  const extra = extraDi(extraGrezzo);
  return { price_cents: base + extra, ...(extra ? { extra_cents: extra } : {}) };
}

/**
 * Le quantita' nuove (`{ indice: qty }`) divise in due:
 *  - `togli`: cio' che scende, da applicare all'ordine (`applicaTogli`);
 *  - `aggiungi`: cio' che sale oltre la partenza, come righe per un ordine
 *    NUOVO (stesso piatto, stesso formato, stessa nota per la cucina).
 * `null` = richiesta non valida.
 */
export function dividiModifica(
  items: VoceItems[] | null | undefined,
  nuove: unknown,
): { togli: Record<number, number>; aggiungi: { id: string; qty: number; variant?: string; note?: string; extra?: number; offerto?: boolean }[] } | null {
  if (!nuove || typeof nuove !== "object" || Array.isArray(nuove)) return null;
  const lista = items ?? [];
  const vere = new Map(righeModificabili(lista).map((r) => [r.i, r]));
  const togli: Record<number, number> = {};
  const aggiungi: { id: string; qty: number; variant?: string; note?: string; extra?: number; offerto?: boolean }[] = [];
  for (const [k, v] of Object.entries(nuove as Record<string, unknown>)) {
    const i = Number(k);
    const q = Number(v);
    const r = vere.get(i);
    if (!r || !Number.isInteger(q) || q < 0 || q > MAX_QTY_RIGA) return null;
    togli[i] = Math.min(q, r.qty);
    if (q > r.qty) {
      const it = lista[i];
      const variant = String(it.variant ?? "").trim();
      const note = String(it.notes ?? "").trim();
      // Il supplemento segue il piatto: una margherita +2 € in piu' resta +2 €.
      const extra = extraDi(it.extra_cents);
      // ...e un piatto offerto resta offerto.
      const offerto = it.offerto === true;
      aggiungi.push({ id: String(it.id ?? ""), qty: q - r.qty, ...(variant ? { variant } : {}), ...(note ? { note } : {}), ...(extra && !offerto ? { extra } : {}), ...(offerto ? { offerto: true } : {}) });
    }
  }
  return { togli, aggiungi };
}
