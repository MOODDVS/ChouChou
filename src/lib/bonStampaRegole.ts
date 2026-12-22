/**
 * IL BUONO REGALO DA COMPILARE A MANO — le regole pure (21/12/2026).
 *
 * La pagina `/print/bon-cadeau` (Admin → Print) stampa un buono vuoto coi
 * colori del ristorante: importi da spuntare, caselle bianche per chi lo
 * riceve, chi lo offre e il messaggio; a destra il tagliando col numero, la
 * scadenza e il riquadro per timbro e firma (con «Émis le … / … / …»).
 * Retro bianco: logo, indirizzo, contatti, orari, sito, e le condizioni
 * nella lingua dell'admin E in inglese (Enzo, 21/12).
 *
 * Formato (Enzo, 21/12): UN buono per foglio, 210 × 99 mm al taglio, con
 * 3 mm di abbondanza tutto intorno (216 × 105 mm) e i segni di taglio.
 *
 * ⚠️ Le condizioni di CARTA non sono quelle del PDF digitale: il buono di
 * carta vale solo firmato e timbrato, non si mostra «sul telefono» e non ha
 * un codice da diffondere. Se il ristoratore ha scritto le sue (in «Vente en
 * ligne»), si usano le sue e si aggiunge la riga della firma; la colonna
 * inglese resta quella di base (le sue righe non si traducono da sole).
 */
import type { LinguaBon } from "./bonPdfRegole";

export const TAGLIO = { w: 210, h: 99, abbondanza: 3 } as const;

export interface TestiCarta {
  bon: string; importo: string; per: string; da: string; messaggio: string;
  numero: string; valido: string; timbro: string; emesso: string;
  utilizzi: string; lingua: string; altro: string;
}

export const TESTI_CARTA: Record<LinguaBon, TestiCarta> = {
  fr: { bon: "Bon cadeau", importo: "Montant", per: "Pour", da: "De la part de", messaggio: "Message", numero: "N° du bon", valido: "Valable jusqu'au", timbro: "Cachet et signature", emesso: "Émis le", utilizzi: "Utilisations", lingua: "Français", altro: "Autre montant" },
  en: { bon: "Gift voucher", importo: "Amount", per: "For", da: "From", messaggio: "Message", numero: "Voucher no.", valido: "Valid until", timbro: "Stamp and signature", emesso: "Issued on", utilizzi: "Uses", lingua: "English", altro: "Other amount" },
  it: { bon: "Buono regalo", importo: "Importo", per: "Per", da: "Da parte di", messaggio: "Messaggio", numero: "N° del buono", valido: "Valido fino al", timbro: "Timbro e firma", emesso: "Emesso il", utilizzi: "Utilizzi", lingua: "Italiano", altro: "Altro importo" },
  nl: { bon: "Cadeaubon", importo: "Bedrag", per: "Voor", da: "Van", messaggio: "Boodschap", numero: "Bonnummer", valido: "Geldig tot", timbro: "Stempel en handtekening", emesso: "Uitgegeven op", utilizzi: "Gebruik", lingua: "Nederlands", altro: "Ander bedrag" },
  es: { bon: "Vale regalo", importo: "Importe", per: "Para", da: "De parte de", messaggio: "Mensaje", numero: "N.º del vale", valido: "Válido hasta", timbro: "Sello y firma", emesso: "Emitido el", utilizzi: "Usos", lingua: "Español", altro: "Otro importe" },
};

/**
 * Il modulo «a righe» (bon.json `"modulo": "righe"`, ChouChou 21/12/2026): come
 * il vecchio buono del ristorante, frasi da completare sui puntini invece di
 * caselle e importi da spuntare.
 */
export interface TestiRighe {
  valore: string; lettere: string; offerto: string; da: string;
  uso: (nome: string, indirizzo: string, tel: string) => string;
  regole: string;
}

export const TESTI_RIGHE: Record<LinguaBon, TestiRighe> = {
  fr: { valore: "d'une valeur de", lettere: "euros", offerto: "offert à", da: "de la part de", uso: (n, i, t) => `à utiliser au restaurant ${n}${i ? `, ${i}` : ""}${t ? ` (sur réservation au ${t})` : ""}`, regole: "Non échangeable, non remboursable" },
  en: { valore: "worth", lettere: "euros", offerto: "offered to", da: "from", uso: (n, i, t) => `to be used at ${n}${i ? `, ${i}` : ""}${t ? ` (booking required: ${t})` : ""}`, regole: "Not exchangeable, not refundable" },
  it: { valore: "del valore di", lettere: "euro", offerto: "offerto a", da: "da parte di", uso: (n, i, t) => `da usare al ristorante ${n}${i ? `, ${i}` : ""}${t ? ` (su prenotazione al ${t})` : ""}`, regole: "Non cambiabile, non rimborsabile" },
  nl: { valore: "ter waarde van", lettere: "euro", offerto: "aangeboden aan", da: "van", uso: (n, i, t) => `te gebruiken in restaurant ${n}${i ? `, ${i}` : ""}${t ? ` (na reservatie op ${t})` : ""}`, regole: "Niet inwisselbaar, niet terugbetaalbaar" },
  es: { valore: "por un valor de", lettere: "euros", offerto: "ofrecido a", da: "de parte de", uso: (n, i, t) => `para usar en el restaurante ${n}${i ? `, ${i}` : ""}${t ? ` (con reserva al ${t})` : ""}`, regole: "No canjeable, no reembolsable" },
};

/** Le condizioni del buono DI CARTA, nelle cinque lingue. La sesta riga e' quella della firma. */
export const CONDIZIONI_CARTA: Record<LinguaBon, string[]> = {
  fr: [
    "Ce bon cadeau est valable jusqu'à la date indiquée au recto. Passé ce délai, il ne peut plus être utilisé ni remboursé.",
    "Il s'utilise au restaurant, en une ou plusieurs fois : le montant non utilisé reste disponible sur le bon jusqu'à sa date de validité.",
    "Il ne peut pas être échangé contre de l'argent, ni remboursé, même en partie, et aucune monnaie n'est rendue.",
    "Présentez le bon avant de régler l'addition. Un bon par table, sauf accord du restaurant.",
    "Le bon est au porteur : il n'est ni remplacé ni bloqué en cas de perte ou de vol.",
    "Il n'est valable que signé et cacheté par le restaurant. Il ne peut pas être revendu.",
    "Les réservations restent soumises aux disponibilités du restaurant.",
  ],
  en: [
    "This gift voucher is valid until the date shown on the front. After that date it can no longer be used or refunded.",
    "It can be used at the restaurant in one or several visits: any unused amount stays on the voucher until its expiry date.",
    "It cannot be exchanged for cash or refunded, even in part, and no change is given.",
    "Please show the voucher before paying the bill. One voucher per table, unless the restaurant agrees otherwise.",
    "The voucher is payable to the bearer: it is not replaced or blocked if lost or stolen.",
    "It is only valid when signed and stamped by the restaurant. It may not be resold.",
    "Reservations remain subject to the restaurant's availability.",
  ],
  it: [
    "Questo buono regalo è valido fino alla data indicata sul fronte. Dopo questa data non può più essere usato né rimborsato.",
    "Si usa al ristorante, in una o più volte: l'importo non usato resta sul buono fino alla scadenza.",
    "Non può essere cambiato in denaro né rimborsato, nemmeno in parte, e non si dà resto.",
    "Presentate il buono prima di pagare il conto. Un buono per tavolo, salvo accordo con il ristorante.",
    "Il buono è al portatore: non viene sostituito né bloccato in caso di perdita o furto.",
    "È valido solo se firmato e timbrato dal ristorante. Non può essere rivenduto.",
    "Le prenotazioni restano soggette alla disponibilità del ristorante.",
  ],
  nl: [
    "Deze cadeaubon is geldig tot de datum op de voorkant. Daarna kan hij niet meer gebruikt of terugbetaald worden.",
    "Hij is te gebruiken in het restaurant, in één of meerdere keren: het niet gebruikte bedrag blijft op de bon tot de vervaldatum.",
    "Hij kan niet ingeruild worden voor geld of terugbetaald, ook niet gedeeltelijk, en er wordt geen wisselgeld gegeven.",
    "Toon de bon voor je de rekening betaalt. Eén bon per tafel, tenzij het restaurant akkoord gaat.",
    "De bon is aan toonder: hij wordt niet vervangen of geblokkeerd bij verlies of diefstal.",
    "Hij is alleen geldig met stempel en handtekening van het restaurant. Hij mag niet doorverkocht worden.",
    "Reservaties blijven afhankelijk van de beschikbaarheid van het restaurant.",
  ],
  es: [
    "Este vale regalo es válido hasta la fecha indicada en el anverso. Pasada esa fecha, ya no puede usarse ni reembolsarse.",
    "Se usa en el restaurante, en una o varias veces: el importe no utilizado sigue en el vale hasta su fecha de validez.",
    "No puede cambiarse por dinero ni reembolsarse, ni siquiera en parte, y no se devuelve cambio.",
    "Presente el vale antes de pagar la cuenta. Un vale por mesa, salvo acuerdo con el restaurante.",
    "El vale es al portador: no se sustituye ni se bloquea en caso de pérdida o robo.",
    "Solo es válido firmado y sellado por el restaurante. No puede revenderse.",
    "Las reservas quedan sujetas a la disponibilidad del restaurante.",
  ],
};

const RIGA_FIRMA = 5;

/** Le condizioni di carta in una lingua: quelle del ristoratore (+ la riga della firma) o la base. */
export function condizioniCarta(scritte: unknown, lang: LinguaBon): string[] {
  const righe = String(scritte ?? "")
    .split(/\r?\n/)
    .map((r) => r.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 9);
  if (!righe.length) return CONDIZIONI_CARTA[lang];
  // Le sue righe uguali a quelle del PDF digitale non dicono niente della firma: si aggiunge.
  return [...righe, CONDIZIONI_CARTA[lang][RIGA_FIRMA]];
}

export interface ColonnaCondizioni { lang: LinguaBon; righe: string[] }

/**
 * Le colonne del retro: la lingua dell'admin e l'inglese. Un admin gia' in
 * inglese ha una colonna sola (non si ripete due volte la stessa cosa).
 */
export function colonneCondizioni(scritte: unknown, langAdmin: LinguaBon): ColonnaCondizioni[] {
  const prima = { lang: langAdmin, righe: condizioniCarta(scritte, langAdmin) };
  if (langAdmin === "en") return [prima];
  return [prima, { lang: "en", righe: CONDIZIONI_CARTA.en }];
}

/** Gli importi da spuntare: quelli di «Vente en ligne» (centesimi), al massimo 5; se no 25/50/75/100/150. */
export function importiCarta(centesimi: unknown): number[] {
  const v = Array.isArray(centesimi)
    ? [...new Set(centesimi.map((c) => Math.round(Number(c))).filter((c) => Number.isFinite(c) && c > 0))].sort((a, b) => a - b)
    : [];
  return (v.length ? v.slice(0, 5) : [2500, 5000, 7500, 10000, 15000]);
}

/** «2500» → «25 €», «1250» → «12,50 €». */
export function euroCarta(c: number): string {
  const e = c / 100;
  return `${Number.isInteger(e) ? String(e) : e.toFixed(2).replace(".", ",")} €`;
}

/** La luminanza relativa (WCAG) di un «#rrggbb», o null. */
export function luminanza(hex: string): number | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const lin = (x: number) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/** Testo leggibile su un colore: true se il colore e' chiaro. */
export function chiaro(hex: string): boolean {
  const L = luminanza(hex);
  return L !== null && L > 0.4;
}

/* ======================================================================== */
/* IL BUONO DIGITALE (22/12/2026) — la stessa pagina con `?t=<pay_token>`:   */
/* importo, nomi e messaggio scritti, il QR del saldo al posto del timbro.  */
/* Il servizio PDF del VPS ne fa il PDF che parte dopo l'acquisto online.   */
/* ======================================================================== */

export const TESTI_DIGITALE: Record<LinguaBon, { scan: string; saldo: string }> = {
  fr: { scan: "Scannez pour voir le solde", saldo: "Solde en ligne" },
  en: { scan: "Scan to see the balance", saldo: "Balance online" },
  it: { scan: "Inquadra per vedere il saldo", saldo: "Saldo online" },
  nl: { scan: "Scan om het saldo te zien", saldo: "Saldo online" },
  es: { scan: "Escanea para ver el saldo", saldo: "Saldo en línea" },
};

/* --------------------------- I NUMERI IN LETTERE --------------------------- */
// Da 0 a 999 999, che per un buono basta e avanza. Francese del BELGIO
// (septante, nonante: i clienti sono a Bruxelles e dintorni).

function fr(n: number): string {
  const U = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
  const D = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante", "septante", "quatre-vingt", "nonante"];
  const sotto100 = (x: number, fine: boolean): string => {
    if (x < 20) return U[x];
    const d = Math.floor(x / 10), u = x % 10;
    if (u === 0) return d === 8 && fine ? "quatre-vingts" : D[d];
    if (u === 1 && d !== 8) return `${D[d]} et un`;
    return `${D[d]}-${U[u]}`;
  };
  const sotto1000 = (x: number, fine: boolean): string => {
    const c = Math.floor(x / 100), r = x % 100;
    if (!c) return sotto100(r, fine);
    const cento = c === 1 ? "cent" : `${U[c]} cent${r === 0 && fine ? "s" : ""}`;
    return r ? `${cento} ${sotto100(r, fine)}` : cento;
  };
  if (n < 1000) return sotto1000(n, true);
  const m = Math.floor(n / 1000), r = n % 1000;
  const mille = m === 1 ? "mille" : `${sotto1000(m, false)} mille`;
  return r ? `${mille} ${sotto1000(r, true)}` : mille;
}

function en(n: number): string {
  const U = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  const D = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  const sotto100 = (x: number) => (x < 20 ? U[x] : D[Math.floor(x / 10)] + (x % 10 ? `-${U[x % 10]}` : ""));
  const sotto1000 = (x: number) => {
    const c = Math.floor(x / 100), r = x % 100;
    if (!c) return sotto100(r);
    return `${U[c]} hundred${r ? ` and ${sotto100(r)}` : ""}`;
  };
  if (n < 1000) return sotto1000(n);
  const m = Math.floor(n / 1000), r = n % 1000;
  return `${sotto1000(m)} thousand${r ? (r < 100 ? ` and ${sotto100(r)}` : ` ${sotto1000(r)}`) : ""}`;
}

function it(n: number): string {
  const U = ["zero", "uno", "due", "tre", "quattro", "cinque", "sei", "sette", "otto", "nove", "dieci", "undici", "dodici", "tredici", "quattordici", "quindici", "sedici", "diciassette", "diciotto", "diciannove"];
  const D = ["", "", "venti", "trenta", "quaranta", "cinquanta", "sessanta", "settanta", "ottanta", "novanta"];
  const sotto100 = (x: number): string => {
    if (x < 20) return U[x];
    const d = D[Math.floor(x / 10)], u = x % 10;
    if (!u) return d;
    const base = u === 1 || u === 8 ? d.slice(0, -1) : d; // ventuno, ventotto
    return base + (u === 3 ? "tré" : U[u]);
  };
  const sotto1000 = (x: number): string => {
    const c = Math.floor(x / 100), r = x % 100;
    if (!c) return sotto100(r);
    const cento = c === 1 ? "cento" : `${U[c]}cento`;
    if (!r) return cento;
    return (Math.floor(r / 10) === 8 ? cento.slice(0, -1) : cento) + sotto100(r); // centottanta
  };
  if (n < 1000) return sotto1000(n);
  const m = Math.floor(n / 1000), r = n % 1000;
  return (m === 1 ? "mille" : `${sotto1000(m)}mila`) + (r ? sotto1000(r) : "");
}

function nl(n: number): string {
  const U = ["nul", "een", "twee", "drie", "vier", "vijf", "zes", "zeven", "acht", "negen", "tien", "elf", "twaalf", "dertien", "veertien", "vijftien", "zestien", "zeventien", "achttien", "negentien"];
  const D = ["", "", "twintig", "dertig", "veertig", "vijftig", "zestig", "zeventig", "tachtig", "negentig"];
  const sotto100 = (x: number): string => {
    if (x < 20) return U[x];
    const d = D[Math.floor(x / 10)], u = x % 10;
    if (!u) return d;
    return `${U[u]}${u === 2 || u === 3 ? "ën" : "en"}${d}`; // tweeëntwintig
  };
  const sotto1000 = (x: number): string => {
    const c = Math.floor(x / 100), r = x % 100;
    if (!c) return sotto100(r);
    return (c === 1 ? "honderd" : `${U[c]}honderd`) + (r ? sotto100(r) : "");
  };
  if (n < 1000) return sotto1000(n);
  const m = Math.floor(n / 1000), r = n % 1000;
  return (m === 1 ? "duizend" : `${sotto1000(m)}duizend`) + (r ? sotto1000(r) : "");
}

function es(n: number): string {
  const U = ["cero", "un", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve"];
  const VENTI = ["veinte", "veintiún", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
  const D = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
  const C = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];
  const sotto100 = (x: number): string => {
    if (x < 20) return U[x];
    if (x < 30) return VENTI[x - 20];
    const d = D[Math.floor(x / 10)], u = x % 10;
    return u ? `${d} y ${U[u]}` : d;
  };
  const sotto1000 = (x: number): string => {
    const c = Math.floor(x / 100), r = x % 100;
    if (!c) return sotto100(r);
    if (x === 100) return "cien";
    return r ? `${C[c]} ${sotto100(r)}` : C[c];
  };
  if (n < 1000) return sotto1000(n);
  const m = Math.floor(n / 1000), r = n % 1000;
  return (m === 1 ? "mil" : `${sotto1000(m)} mil`) + (r ? ` ${sotto1000(r)}` : "");
}

const PAROLE: Record<LinguaBon, (n: number) => string> = { fr, en, it, nl, es };

/**
 * L'importo in lettere, con la moneta: «cent euros», «septante-cinq euros et
 * cinquante cents», «one hundred euros», «cento euro», «honderd euro»,
 * «cien euros». Fuori da 0–999 999 euro: «».
 */
export function importoInLettere(centesimi: number, lang: LinguaBon): string {
  const c = Math.round(Number(centesimi));
  if (!Number.isFinite(c) || c < 0 || c >= 100_000_000) return "";
  const e = Math.floor(c / 100), ct = c % 100;
  const P = PAROLE[lang] ?? fr;
  const euro: Record<LinguaBon, [string, string]> = { fr: ["euro", "euros"], en: ["euro", "euros"], it: ["euro", "euro"], nl: ["euro", "euro"], es: ["euro", "euros"] };
  const cent: Record<LinguaBon, [string, string, string]> = { fr: ["cent", "cents", "et"], en: ["cent", "cents", "and"], it: ["centesimo", "centesimi", "e"], nl: ["cent", "cent", "en"], es: ["céntimo", "céntimos", "con"] };
  const [eu1, euN] = euro[lang] ?? euro.fr;
  const [c1, cN, e_] = cent[lang] ?? cent.fr;
  // «un euro» (es), «uno euro» → «un euro» in italiano si dice «un euro».
  const parolaEuro = (n: number) => (lang === "it" && n === 1 ? "un" : P(n));
  const parte = `${parolaEuro(e)} ${e === 1 ? eu1 : euN}`;
  if (!ct) return parte;
  return `${parte} ${e_} ${lang === "it" && ct === 1 ? "un" : P(ct)} ${ct === 1 ? c1 : cN}`;
}
