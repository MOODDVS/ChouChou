/**
 * IL MODULO DI CONTATTO USATO COME RIPETITORE DI SPAM (28/12/2026) — regole
 * pure, provate da `tests/contattoAntispam.test.mjs`.
 *
 * Il caso vero (L'Arte della Pizza, 27–28/12): decine di messaggi tipo
 * «-> https://share.google/… << Access an unexpected option», nome e telefono
 * inventati, email di una VITTIMA. Lo scopo non e' il ristorante: e' la COPIA
 * che il motore mandava all'indirizzo scritto nel modulo, col messaggio
 * dentro. Cosi' la vittima riceveva il link truffa dal dominio verificato del
 * ristorante, col suo logo — e la reputazione del dominio (e del conto
 * Resend) la pagava il ristorante.
 *
 * Le difese:
 *   1. la copia al cliente NON contiene piu' il messaggio (in `contact.ts`):
 *      senza il testo, il modulo non serve piu' a niente a chi lo usa cosi';
 *   2. link nel nome o nell'oggetto, o un messaggio fatto quasi solo di un
 *      link → «scarta»: si risponde ok e non parte niente (come il tranello);
 *   3. link nel messaggio → «sospetto»: arriva al ristorante con un avviso e i
 *      link resi non cliccabili, nessuna copia al cliente, nessuna push;
 *   4. al massimo 2 copie al giorno verso lo stesso indirizzo.
 */

export type EsitoContatto = "ok" | "sospetto" | "scarta";

/** Accorciatori e condivisioni usati per nascondere la destinazione. */
const ACCORCIATORI = /\b(?:share\.google|bit\.ly|t\.co|tinyurl\.com|goo\.gl|is\.gd|cutt\.ly|rb\.gy|t\.me|wa\.me|ow\.ly|s\.id|shorturl\.at|rebrand\.ly)\b/i;

/** C'e' un link? (protocollo, www., accorciatore, o dominio seguito da un percorso). */
export function contieneLink(s: string): boolean {
  const t = String(s ?? "");
  return /\bhttps?:\/\//i.test(t)
    || /:\/\//.test(t)
    || /\bwww\./i.test(t)
    || ACCORCIATORI.test(t)
    || /\b[a-z0-9-]{2,}\.[a-z]{2,10}\/\S/i.test(t);
}

/** Quanto testo resta togliendo i link (per riconoscere «solo un link + frase fatta»). */
function testoSenzaLink(s: string): string {
  return String(s ?? "")
    .replace(/\S*:\/\/\S+/g, " ")
    .replace(/\bwww\.\S+/gi, " ")
    .replace(/\b[a-z0-9-]{2,}\.[a-z]{2,10}\/\S*/gi, " ")
    .replace(/[<>\-=*_#|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function valutaContatto(c: { nome: string; oggetto?: string; messaggio: string }): EsitoContatto {
  if (contieneLink(c.nome) || contieneLink(c.oggetto ?? "")) return "scarta";
  if (!contieneLink(c.messaggio)) return "ok";
  // Il modello delle campagne: una freccia, un link, una frase da volantino.
  // Un cliente vero che incolla un link scrive anche qualcosa intorno.
  const resto = testoSenzaLink(c.messaggio);
  if (resto.split(" ").filter(Boolean).length < 25) return "scarta";
  return "sospetto";
}

/**
 * I link resi non cliccabili per l'email al ristorante (le caselle di posta
 * trasformano in link anche il testo semplice): `https://a.b/c` → `hxxps[:]//a[.]b/c`.
 */
export function disinnesca(s: string): string {
  return String(s ?? "")
    .replace(/\bhttp(s?):\/\//gi, "hxxp$1[:]//")
    .replace(/:\/\//g, "[:]//")
    .replace(/\bwww\./gi, "www[.]")
    .replace(/\b([a-z0-9-]{2,})\.([a-z]{2,10})(?=\/|\b)/gi, "$1[.]$2");
}

/** Al massimo `max` copie verso lo stesso indirizzo in 24 ore (memoria del processo). */
const copie = new Map<string, number[]>();
export function copiaPermessa(email: string, ora = Date.now(), max = 2): boolean {
  const k = String(email ?? "").trim().toLowerCase();
  const giorno = 24 * 3600 * 1000;
  const viste = (copie.get(k) ?? []).filter((t) => ora - t < giorno);
  if (viste.length >= max) { copie.set(k, viste); return false; }
  viste.push(ora);
  copie.set(k, viste);
  if (copie.size > 5000) copie.delete(copie.keys().next().value as string);
  return true;
}
