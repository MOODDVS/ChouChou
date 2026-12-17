/**
 * LA VENDITA DEI BUONI SUL SITO — le regole, pure, senza database (17/12/2026).
 *
 * Stesso patto di `buoniRegole.ts`: qui dentro non si legge niente, quindi i
 * test (`tests/buoniVendita.test.mjs`) girano sulla funzione vera.
 *
 * Il ristoratore decide in Marketing → Bons cadeaux → «Vente en ligne»
 * (`app_config.gift_shop`, del MARCHIO: il buono si spende ovunque):
 * gli importi proposti, l'importo libero, la validita', l'invio postale.
 * Il cliente compra su `/bon-cadeau` (components/BonCadeau.astro).
 *
 * ⚠️ IL PREZZO LO DICE IL SERVER, MAI LA PAGINA. La pagina manda l'importo
 * scelto; qui si controlla che sia fra quelli proposti o dentro i limiti
 * dell'importo libero, e le spese di spedizione si prendono dalla
 * configurazione, non dal corpo della richiesta. Una pagina modificata a
 * mano non deve poter comprare un buono da 100 € pagandone 1.
 */

export interface ConfigVendita {
  /** La vendita e' accesa. Spenta, la pagina dice che non si vende online. */
  on: boolean;
  /** Gli importi proposti, in centesimi, in ordine crescente. */
  amounts: number[];
  /** Importo libero: il cliente scrive la cifra, fra `min` e `max`. */
  free: boolean;
  min: number;
  max: number;
  /** Validita' in mesi dall'acquisto. 0 = senza scadenza. */
  months: number;
  /** Invio postale del buono stampato, e quanto costa. */
  ship: boolean;
  ship_cents: number;
  /** Le condizioni sul retro del PDF, una per riga, nella lingua dell'admin.
   *  Vuoto = quelle di base del motore (`bonPdfRegole.ts`). Valgono per
   *  TUTTI i buoni, anche quelli creati a mano. */
  conditions: string;
}

export const CONFIG_VENDITA_BASE: ConfigVendita = {
  on: false,
  amounts: [2500, 5000, 7500, 10000],
  free: true,
  min: 2000,
  max: 30000,
  months: 12,
  ship: false,
  ship_cents: 490,
  conditions: "",
};

/** Le validita' che l'admin puo' scegliere. */
export const MESI_VALIDITA = [0, 6, 12, 24] as const;

/** Il tetto di un buono: oltre, e' un errore di battitura. */
export const BUONO_MAX_CENTS = 100000;

const cent = (v: unknown): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * La configurazione come la scrive l'admin, ripulita. Accetta la stringa di
 * `app_config` o l'oggetto; qualunque cosa storta torna ai valori di base.
 */
export function leggiConfigVendita(raw: unknown): ConfigVendita {
  let o: Record<string, unknown> = {};
  try {
    o = (typeof raw === "string" ? JSON.parse(raw || "{}") : raw) as Record<string, unknown>;
  } catch {
    o = {};
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) o = {};
  const b = CONFIG_VENDITA_BASE;
  const importi = Array.isArray(o.amounts)
    ? [...new Set((o.amounts as unknown[]).map(cent).filter((c) => c > 0 && c <= BUONO_MAX_CENTS))].sort((x, y) => x - y).slice(0, 12)
    : b.amounts;
  let min = "min" in o ? cent(o.min) : b.min;
  let max = "max" in o ? cent(o.max) : b.max;
  if (!min) min = 100;
  if (!max || max > BUONO_MAX_CENTS) max = BUONO_MAX_CENTS;
  if (min > max) [min, max] = [max, min];
  const mesi = Number(o.months);
  const ship = "ship_cents" in o ? Math.max(0, Math.round(Number(o.ship_cents) || 0)) : b.ship_cents;
  return {
    on: o.on === true,
    amounts: importi,
    free: "free" in o ? o.free === true : b.free,
    min,
    max,
    months: (MESI_VALIDITA as readonly number[]).includes(mesi) ? mesi : b.months,
    ship: o.ship === true,
    ship_cents: Math.min(ship, 10000),
    conditions: typeof o.conditions === "string" ? o.conditions.replace(/\r\n/g, "\n").trim().slice(0, 2000) : "",
  };
}

/** Si puo' comprare qualcosa? Acceso, e almeno un importo possibile. */
export function venditaAperta(c: ConfigVendita): boolean {
  return c.on && (c.amounts.length > 0 || c.free);
}

const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** `oggi` + `mesi`, stesso giorno del mese (il 31 diventa l'ultimo del mese). */
export function scadenzaDa(oggi: string, mesi: number): string | null {
  if (!mesi || !RE_DATA.test(oggi)) return null;
  const [a, m, g] = oggi.split("-").map(Number);
  const tot = m - 1 + mesi;
  const anno = a + Math.floor(tot / 12);
  const mese = (tot % 12) + 1;
  const ultimo = new Date(Date.UTC(anno, mese, 0)).getUTCDate();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${anno}-${p(mese)}-${p(Math.min(g, ultimo))}`;
}

/** Un giorno dopo `oggi` di `giorni` (date ISO, senza fuso). */
function piuGiorni(oggi: string, giorni: number): string {
  const d = new Date(`${oggi}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + giorni);
  return d.toISOString().slice(0, 10);
}

export interface RichiestaAcquisto {
  amount_cents?: unknown;
  sender_name?: unknown;
  recipient_name?: unknown;
  message?: unknown;
  /** "email" = PDF per e-mail · "post" = buono stampato per posta. */
  delivery?: unknown;
  /** Con l'e-mail: "me" = all'acquirente · "recipient" = al destinatario. */
  to?: unknown;
  recipient_email?: unknown;
  /** Il giorno dell'invio al destinatario (YYYY-MM-DD). Vuoto = subito. */
  send_at?: unknown;
  buyer_email?: unknown;
  buyer_phone?: unknown;
  ship_address?: unknown;
  ship_zip?: unknown;
  ship_city?: unknown;
  ship_country?: unknown;
}

export interface AcquistoValido {
  initial_cents: number;
  shipping_cents: number;
  totale_cents: number;
  expires_at: string | null;
  sender_name: string;
  recipient_name: string;
  message: string | null;
  sender_email: string;
  sender_phone: string | null;
  recipient_email: string | null;
  send_at: string | null;
  ship: boolean;
  ship_address: string | null;
  ship_zip: string | null;
  ship_city: string | null;
  ship_country: string | null;
}

/** Il codice dell'errore: la pagina lo traduce. */
export type ErroreAcquisto =
  | "closed" | "amount" | "names" | "buyer_email" | "recipient_email" | "date" | "ship_off" | "ship_fields";

const txt = (v: unknown, max: number): string => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);

/**
 * Controlla un acquisto e rende la riga da scrivere, o il motivo del no.
 * `oggi` e' il giorno del ristorante (YYYY-MM-DD), non quello del server.
 */
export function validaAcquisto(
  cfg: ConfigVendita,
  r: RichiestaAcquisto,
  oggi: string,
): { ok: true; dati: AcquistoValido } | { ok: false; errore: ErroreAcquisto } {
  if (!venditaAperta(cfg)) return { ok: false, errore: "closed" };

  const importo = cent(r.amount_cents);
  const proposto = cfg.amounts.includes(importo);
  const libero = cfg.free && importo >= cfg.min && importo <= cfg.max;
  if (!importo || importo > BUONO_MAX_CENTS || !(proposto || libero)) return { ok: false, errore: "amount" };

  const mittente = txt(r.sender_name, 120);
  const destinatario = txt(r.recipient_name, 120);
  if (!mittente || !destinatario) return { ok: false, errore: "names" };

  const email = txt(r.buyer_email, 200).toLowerCase();
  if (!RE_EMAIL.test(email)) return { ok: false, errore: "buyer_email" };

  const posta = r.delivery === "post";
  if (posta && !cfg.ship) return { ok: false, errore: "ship_off" };

  let emailDest: string | null = null;
  let invio: string | null = null;
  if (!posta && r.to === "recipient") {
    emailDest = txt(r.recipient_email, 200).toLowerCase();
    if (!RE_EMAIL.test(emailDest)) return { ok: false, errore: "recipient_email" };
    const d = txt(r.send_at, 10);
    if (d) {
      // Da oggi a un anno: una data nel passato o fra tre anni e' un errore.
      if (!RE_DATA.test(d) || d < oggi || d > piuGiorni(oggi, 366)) return { ok: false, errore: "date" };
      invio = d > oggi ? d : null; // oggi = subito
    }
  }

  let sped = { ship_address: null as string | null, ship_zip: null as string | null, ship_city: null as string | null, ship_country: null as string | null };
  if (posta) {
    sped = {
      ship_address: txt(r.ship_address, 200) || null,
      ship_zip: txt(r.ship_zip, 20) || null,
      ship_city: txt(r.ship_city, 120) || null,
      ship_country: txt(r.ship_country, 80) || null,
    };
    if (!sped.ship_address || !sped.ship_zip || !sped.ship_city) return { ok: false, errore: "ship_fields" };
  }
  const spese = posta ? cfg.ship_cents : 0;
  const messaggio = String(r.message ?? "").trim().slice(0, 500);

  return {
    ok: true,
    dati: {
      initial_cents: importo,
      shipping_cents: spese,
      totale_cents: importo + spese,
      expires_at: scadenzaDa(oggi, cfg.months),
      sender_name: mittente,
      recipient_name: destinatario,
      message: messaggio || null,
      sender_email: email,
      sender_phone: txt(r.buyer_phone, 40) || null,
      recipient_email: emailDest,
      send_at: invio,
      ship: posta,
      ...sped,
    },
  };
}

/**
 * Il buono va al destinatario adesso? Si', se ha un indirizzo, non e' ancora
 * partito e il suo giorno e' arrivato (dalle 8:00 ora del ristorante: un
 * regalo che arriva alle 0:05 del compleanno si apre al risveglio, ma in
 * fondo a una pila di email della notte).
 */
export function daInviareOra(
  b: { recipient_email?: string | null; recipient_sent_at?: string | null; send_at?: string | null; paid?: boolean | null },
  oggi: string,
  ora: number,
): boolean {
  if (!b.recipient_email || b.recipient_sent_at || b.paid === false) return false;
  if (!b.send_at) return true;
  return b.send_at < oggi || (b.send_at === oggi && ora >= 8);
}
