/**
 * CATALOGO PRINT (MOODD) — prodotti fisici stampabili on-demand che il
 * ristorante ordina a MOODD (menu, e in futuro business cards, set de
 * table, flyer…). STEP 1: solo definizione + prezzi, gestiti dal super
 * admin nella pagina /admin/super (onglet « Print »).
 *
 * ARCHITETTURA: ogni cliente ha il SUO database. Non esiste un default
 * condiviso a livello DB. Quindi:
 *   - PRINT_DEFAULTS  = il « seed » consigliato, vive nel codice e viaggia
 *                       in ogni deployment (uguale per tutti i clienti).
 *   - app_config.print_catalog = i valori REALI di QUESTO cliente (JSON),
 *                       scritti solo dal super admin. Se assenti, si usano
 *                       i default. Nessun « merge »: o eredita il seed, o
 *                       ha il suo listino.
 *
 * PREZZI: in centesimi (come price_cents ovunque nel progetto), riferiti
 * al LOTTO (non al singolo pezzo), SENZA IVA (MOODD fattura da Dubai il
 * servizio di gestione senza IVA).
 *
 * NB: gli ORDINI (step 3) NON staranno qui — avranno una tabella dedicata
 * (print_orders) con lo snapshot del PDF. Qui vive solo la configurazione.
 */

export interface PrintTier {
  /** Quantità del lotto (numero di copie), intero > 0. */
  qty: number;
  /** Prezzo del lotto in centesimi, intero >= 0, senza IVA. */
  price_cents: number;
}

/** Caratteristiche fisse (etichette tradotte in admin.ts, valori liberi). */
export interface PrintMeta {
  /** Formato, es. "A3 plié en A4". */
  format?: string;
  /** Numero di pagine, es. "4". */
  pages?: string;
  /** Carta / grammatura, es. "170 g/m²". */
  paper?: string;
  /** Colore, es. "Quadrichromie". */
  color?: string;
}

export interface PrintProduct {
  /** Id stabile usato negli URL, non cambia mai (es. "menu"). */
  slug: string;
  /** Nome mostrato (es. "Menu"). */
  label: string;
  /** Pagina che genera il PDF di questo prodotto (es. "/print/menu"). */
  route: string;
  /** Mostrato o no nella (futura) pagina Print del cliente. */
  visible: boolean;
  /** Caratteristiche mostrate sulla card (formato, pagine, carta, colore). */
  meta: PrintMeta;
  /** Fasce di quantità con prezzo del lotto. */
  tiers: PrintTier[];
}

/** Chiavi meta ammesse (fisse). */
export const PRINT_META_KEYS = ["format", "pages", "paper", "color"] as const;
export type PrintMetaKey = (typeof PRINT_META_KEYS)[number];

/** Chiave in app_config che contiene il catalogo (JSON) del cliente. */
export const K_PRINT_CATALOG = "print_catalog";

/**
 * Seed consigliato MOODD. `visible: false` di default: un nuovo cliente
 * ha il prodotto definito ma nascosto finché il super admin non mette i
 * prezzi giusti e accende lo switch.
 */
export const PRINT_DEFAULTS: PrintProduct[] = [
  {
    slug: "menu",
    label: "Menu",
    route: "/print/menu",
    visible: false,
    meta: { format: "A3 plié en A4", pages: "4", paper: "170 g/m²", color: "Quadrichromie" },
    tiers: [
      { qty: 25, price_cents: 9000 },
      { qty: 50, price_cents: 15000 },
      { qty: 75, price_cents: 20000 },
      { qty: 100, price_cents: 24000 },
    ],
  },
  {
    slug: "set-de-table",
    label: "Set de table",
    route: "/print/setdetable",
    visible: false,
    meta: { format: "A3 (420 × 297 mm)", pages: "1", paper: "120 g/m²", color: "Quadrichromie" },
    // ⚠️ NESSUNA FASCIA, e non è una dimenticanza. Le fasce sono PREZZI, e un
    // prezzo inventato nel seed è peggio di nessun prezzo: viaggia in ogni
    // deployment, si vede nel pannello come se fosse una decisione presa, e
    // il giorno che qualcuno lo legge per fare un'offerta è già partito.
    // Un prodotto visibile SENZA fasce è previsto (`validaCatalogo` lo
    // accetta apposta): il ristoratore vede l'anteprima e scarica il PDF, il
    // bottone «Commander» non compare. Il super admin mette i prezzi quando
    // li ha, e da quel momento si ordina.
    tiers: [],
  },
  {
    slug: "business-cards",
    label: "Cartes de visite",
    route: "/print/businesscard",
    visible: false,
    meta: { format: "85 × 55 mm", pages: "2 (recto-verso)", paper: "350 g/m²", color: "Quadrichromie" },
    tiers: [
      { qty: 100, price_cents: 4000 },
      { qty: 250, price_cents: 6000 },
      { qty: 500, price_cents: 9000 },
      { qty: 1000, price_cents: 14000 },
    ],
  },
  {
    // La pagina e' del MOTORE (`src/pages/print/bon-cadeau.astro`, 21/12/2026):
    // ce l'hanno tutti i clienti, coi loro colori. Il super admin la trova fra
    // le «pagine trovate» e la aggiunge: nome e caratteristiche vengono da qui.
    slug: "bon-cadeau",
    label: "Bon cadeau à remplir",
    route: "/print/bon-cadeau",
    visible: false,
    meta: { format: "210 × 99 mm + 3 mm de fond perdu", pages: "2 (recto-verso)", paper: "350 g/m²", color: "Quadrichromie" },
    tiers: [],
  },
];

const SLUG_RE = /^[a-z0-9-]{1,40}$/;
const MAX_PRODUCTS = 50;
const MAX_TIERS = 20;
const MAX_CENTS = 100_000_00; // 100 000 € per lotto: tetto di sicurezza

function toInt(v: unknown): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : NaN;
}

/** Ordina e ripulisce le fasce: qty intero > 0, prezzo intero valido, per qty crescente, senza duplicati di qty. */
function normalizzaTiers(raw: unknown): PrintTier[] {
  if (!Array.isArray(raw)) return [];
  const viste = new Set<number>();
  const out: PrintTier[] = [];
  for (const t of raw) {
    if (!t || typeof t !== "object") continue;
    const qty = toInt((t as any).qty);
    const price = toInt((t as any).price_cents);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    if (!Number.isFinite(price) || price < 0) continue;
    if (viste.has(qty)) continue;
    viste.add(qty);
    out.push({ qty, price_cents: Math.min(price, MAX_CENTS) });
  }
  out.sort((a, b) => a.qty - b.qty);
  return out.slice(0, MAX_TIERS);
}

/** Ripulisce le caratteristiche: solo chiavi note, stringhe trimmate (max 60). */
function normalizzaMeta(raw: unknown): PrintMeta {
  const out: PrintMeta = {};
  if (!raw || typeof raw !== "object") return out;
  for (const k of PRINT_META_KEYS) {
    const v = String((raw as any)[k] ?? "").trim().slice(0, 60);
    if (v) out[k] = v;
  }
  return out;
}

/**
 * Normalizza un catalogo qualunque (da DB o da body API) in una forma
 * sicura. Non lancia mai: scarta ciò che non è valido.
 */
export function normalizzaCatalogo(raw: unknown): PrintProduct[] {
  let arr: unknown = raw;
  if (typeof raw === "string") {
    try { arr = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(arr)) return [];
  const slugVisti = new Set<string>();
  const out: PrintProduct[] = [];
  for (const p of arr) {
    if (!p || typeof p !== "object") continue;
    const slug = String((p as any).slug ?? "").trim().toLowerCase();
    if (!SLUG_RE.test(slug) || slugVisti.has(slug)) continue;
    slugVisti.add(slug);
    const label = String((p as any).label ?? slug).trim().slice(0, 80) || slug;
    const route = String((p as any).route ?? "").trim().slice(0, 120);
    out.push({
      slug,
      label,
      route: /^\//.test(route) ? route : "",
      visible: Boolean((p as any).visible),
      meta: normalizzaMeta((p as any).meta),
      tiers: normalizzaTiers((p as any).tiers),
    });
  }
  return out.slice(0, MAX_PRODUCTS);
}

/**
 * Valida un catalogo in arrivo dall'API (PUT). Ritorna il catalogo
 * ripulito, oppure un messaggio d'errore leggibile per il super admin.
 */
export function validaCatalogo(raw: unknown): { catalog?: PrintProduct[]; error?: string } {
  if (!Array.isArray(raw)) return { error: "Catalogue invalide." };
  // ⚠️ Un prodotto VISIBILE SENZA QUANTITA' non e' un errore: e' una scelta.
  // Vuol dire «il PDF si scarica, ma non si ordina» — il ristoratore vede
  // l'anteprima e il bottone PDF, e il bottone Commander non compare affatto.
  // Prima questa funzione lo rifiutava, e l'unico modo di dare un PDF senza
  // venderlo era nascondere il prodotto, cioe' non darlo.
  //
  // Il server resta coperto lo stesso: `print-order` cerca la fascia chiesta
  // fra quelle del prodotto, e senza fasce non ne trova nessuna. Un ordine
  // costruito a mano si ferma con `err.qtyGone`, non passa a prezzo zero.
  return { catalog: normalizzaCatalogo(raw) };
}
