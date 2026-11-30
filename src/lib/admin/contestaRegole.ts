/**
 * CONTESTARE UNA RECENSIONE GOOGLE (Enzo, 30/11/2026).
 *
 * C'e' chi vende «togliamo le recensioni negative» a 50 € l'una. Google ne
 * toglie SOLO una cosa: le recensioni che violano le sue regole — mai quelle
 * semplicemente negative («Do not report a review just because you disagree
 * with it»). Quelle il ristoratore le segnala gratis in un minuto: qui il
 * motore lo accompagna.
 *
 * ⚠️ NIENTE API: la Business Profile API legge e risponde alle recensioni ma
 * NON le segnala. Si segnala dallo strumento di Google (`URL_STRUMENTO`): il
 * motore apre quello, dice cosa toccare e tiene il filo (segnalata → esito →
 * ricorso → tolta). «Tolta» la vede da solo il sync: una recensione
 * contestata che Google non manda piu' e' stata rimossa.
 *
 * E una guardia: Google VIETA di offrire qualcosa (sconti, regali, pizze) in
 * cambio della rimozione o della modifica di una recensione negativa, e
 * punisce la scheda (nuove recensioni bloccate, recensioni nascoste, avviso
 * «recensioni false rimosse»). `chiedeRimozioneInCambio` lo riconosce nel
 * testo di una risposta, prima che si pubblichi.
 *
 * ⚠️ NESSUN IMPORT: lo leggono la pagina, le API e vitest.
 */

/** Lo strumento di Google per segnalare e fare ricorso (Gestione recensioni). */
export const URL_STRUMENTO = "https://support.google.com/business/workflow/9945796";

/** Lo strumento nella lingua dell'admin. */
export function urlStrumento(lingua: string): string {
  const hl = /^[a-z]{2}$/.test(lingua) ? lingua : "fr";
  return `${URL_STRUMENTO}?hl=${hl}`;
}

/**
 * I MOTIVI, nello stesso ordine e con gli stessi nomi del menu di Google
 * (Fuori tema, Spam, Conflitto d'interessi, Linguaggio volgare, Bullismo o
 * molestie, Discriminazione o incitamento all'odio, Informazioni personali).
 * «nessuno» non si segnala: e' un'esperienza negativa raccontata, e Google la
 * lascia.
 */
export const MOTIVI_CONTESTA = [
  "fuoritema", "spam", "conflitto", "volgare", "molestie", "odio", "personali",
] as const;
export type MotivoContesta = (typeof MOTIVI_CONTESTA)[number];

export function motivoValido(m: unknown): m is MotivoContesta {
  return typeof m === "string" && (MOTIVI_CONTESTA as readonly string[]).includes(m);
}

/**
 * GLI STATI. `segnalata` (aspetta Google, qualche giorno) → `rifiutata`
 * («nessuna violazione», detto dal ristoratore) → `ricorso` (UNO solo per
 * Google) → `tolta` (la vede il sync). Annullare cancella tutto.
 */
export const STATI_CONTESTA = ["segnalata", "rifiutata", "ricorso", "tolta"] as const;
export type StatoContesta = (typeof STATI_CONTESTA)[number];

/** Le azioni dell'API e lo stato a cui portano; `annulla` svuota. */
export const AZIONI_CONTESTA = ["segnala", "rifiutata", "ricorso", "annulla"] as const;
export type AzioneContesta = (typeof AZIONI_CONTESTA)[number];

/**
 * Da quale stato si puo' fare quale azione. «segnala» si rifa' anche dopo un
 * annulla (stato vuoto); il ricorso solo dopo un rifiuto, ed e' uno.
 */
export function prossimoStato(attuale: string | null | undefined, azione: AzioneContesta): StatoContesta | null | "vietato" {
  const s = attuale ?? null;
  if (azione === "annulla") return s === "tolta" ? "vietato" : null;
  if (azione === "segnala") return s === null ? "segnalata" : "vietato";
  if (azione === "rifiutata") return s === "segnalata" ? "rifiutata" : "vietato";
  if (azione === "ricorso") return s === "rifiutata" ? "ricorso" : "vietato";
  return "vietato";
}

/** Google decide «di solito in qualche giorno»: dopo 5 il motore ricorda di guardare l'esito. */
export const GIORNI_ESITO = 5;

export function daControllare(stato: string | null | undefined, dal: string | null | undefined, adesso = Date.now()): boolean {
  if (stato !== "segnalata" && stato !== "ricorso") return false;
  const t = dal ? new Date(dal).getTime() : NaN;
  return Number.isFinite(t) && adesso - t >= GIORNI_ESITO * 86_400_000;
}

/** Si propone «Contesta» solo sulle recensioni da 1 a 3 stelle, e solo finche' non e' contestata. */
export function contestabile(rating: unknown, stato: string | null | undefined): boolean {
  const n = Number(rating);
  return !stato && Number.isFinite(n) && n >= 1 && n <= 3;
}

// ---------------------------------------------------------------------------
// I SUGGERIMENTI: solo i segni che si leggono nel testo senza indovinare.
// Una recensione falsa o di un concorrente non si riconosce dalle parole:
// lo sa il ristoratore, e la sceglie lui.

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const RE_LINK = /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\.[a-z]{2,}/i;
const RE_EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const RE_TELEFONO = /(?:\+|\b00)\d[\d\s./-]{7,}\d|\b0\d(?:[\s./-]?\d){7,}\b/;

/** Parolacce comuni nelle cinque lingue dell'admin (radici, gia' senza accenti). */
const VOLGARI = [
  "merda", "cazz", "stronz", "vaffancul", "coglion", "puttan", "minchia",
  "merde", "putain", "connard", "connasse", "encul", "salope", "batard", "nique",
  "fuck", "shit", "bitch", "asshole", "bastard",
  "kut", "klootzak", "lul ", "godverdomme", "tering", "kanker",
  "mierda", "joder", "gilipollas", "cabron", "puta",
];

/** I motivi che il testo stesso suggerisce (puo' essere vuoto). */
export function motiviSuggeriti(commento: string | null | undefined): MotivoContesta[] {
  const t = String(commento ?? "");
  if (!t.trim()) return [];
  const out: MotivoContesta[] = [];
  if (RE_LINK.test(t) || RE_EMAIL.test(t)) out.push("spam");
  if (RE_TELEFONO.test(t)) out.push("personali");
  const n = ` ${norm(t)} `;
  if (VOLGARI.some((v) => n.includes(v))) out.push("volgare");
  return out;
}

// ---------------------------------------------------------------------------
// LA GUARDIA DELLE RISPOSTE.

/** «togliere / modificare» nelle cinque lingue (radici, senza accenti). */
const TOGLIERE = [
  "rimuov", "rimoss", "togli", "tolt", "cancell", "elimin", "ritir", "modific", "cambi",
  "supprim", "retir", "enlev", "effac", "modifi", "chang",
  "remov", "delet", "take down", "take it down", "edit", "updat",
  "verwijder", "aanpas", "wijzig", "intrek",
  "quit", "borr",
];
/** «recensione» nelle cinque lingue. */
const RECENSIONE = [
  "recension", "commento", "stell", "giudizi",
  "avis", "commentaire", "etoile", "note ",
  "review", "rating", "comment", "star",
  "recensie", "beoordeling",
  "resena", "opinion", "comentario", "valoracion",
];
/** Un regalo o una condizione: «a patto», «in cambio», «gratis», «offerte»… */
const IN_CAMBIO = [
  "a patto", "in cambio", "a condizione", "purche", "gratis", "offert", "offr", "regal", "sconto", "omaggio",
  "a condition", "en echange", "gratuit", "cadeau", "reduction", "remise",
  "in exchange", "on condition", "provided that", "for free", "free ", "discount", "voucher", "on us",
  "in ruil", "op voorwaarde", "gratis", "korting", "cadeaubon",
  "a cambio", "con la condicion", "siempre que", "gratis", "descuento", "regalo", "invitamos",
];

/** Quanti caratteri al massimo fra «togliere» e «recensione» perche' si leggano insieme. */
const VICINI = 60;

function vicini(t: string, a: readonly string[], b: readonly string[]): boolean {
  for (const x of a) {
    for (let i = t.indexOf(x); i >= 0; i = t.indexOf(x, i + 1)) {
      const da = Math.max(0, i - VICINI);
      const finestra = t.slice(da, i + x.length + VICINI);
      if (b.some((y) => finestra.includes(y))) return true;
    }
  }
  return false;
}

/**
 * La risposta chiede di togliere o cambiare la recensione IN CAMBIO di
 * qualcosa? Servono tutte e due: chiedere di toglierla e basta e' permesso
 * (si puo' anche spiegare), offrire qualcosa e basta pure (scusarsi con un
 * dolce). Insieme no.
 */
export function chiedeRimozioneInCambio(testo: string | null | undefined): boolean {
  const t = ` ${norm(String(testo ?? ""))} `;
  if (t.trim().length < 10) return false;
  return vicini(t, TOGLIERE, RECENSIONE) && IN_CAMBIO.some((x) => t.includes(x));
}
