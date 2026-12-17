/**
 * IL PDF DEL BUONO REGALO — le regole pure (17/12/2026).
 *
 * Il disegno sta in `bonPdf.ts`; qui i testi e i conti che si possono
 * provare senza un PDF (`tests/bonPdf.test.mjs`):
 *   - i testi del FRONTE, nella lingua di chi riceve il buono;
 *   - le CONDIZIONI del retro, nella lingua dell'ADMIN del ristoratore
 *     (le sue condizioni: le scrive lui o le prende da qui);
 *   - gli orari in poche righe («Lun–Ven 12:00–14:30 · 18:30–22:30»);
 *   - l'indirizzo del QR (`/bon?c=CODICE`), che apre la pagina del saldo.
 */

export type LinguaBon = "fr" | "en" | "it" | "nl" | "es";
export const LINGUE_BON: LinguaBon[] = ["fr", "en", "it", "nl", "es"];
export const linguaBon = (x: unknown): LinguaBon | "" => {
  const c = typeof x === "string" ? x.trim().toLowerCase() : "";
  return (LINGUE_BON as string[]).includes(c) ? (c as LinguaBon) : "";
};

export interface TestiFronte {
  bonCadeau: string; votreCode: string; per: string; daParteDi: string;
  valable: (d: string) => string; senzaScadenza: string; uso: string;
  restano: (resto: string, iniziale: string) => string;
}
export const TESTI_FRONTE: Record<LinguaBon, TestiFronte> = {
  fr: { bonCadeau: "Bon cadeau", votreCode: "Votre code", per: "Pour", daParteDi: "de la part de", valable: (d) => `Valable jusqu'au ${d}`, senzaScadenza: "Sans date limite", uso: "À présenter sur place, en une ou plusieurs fois, ou à saisir lors d'une commande en ligne. Scannez le QR pour voir le solde.", restano: (r, i) => `Il reste ${r} sur ${i}` },
  en: { bonCadeau: "Gift card", votreCode: "Your code", per: "For", daParteDi: "from", valable: (d) => `Valid until ${d}`, senzaScadenza: "No expiry date", uso: "Show it on site, in one or several visits, or enter it when ordering online. Scan the QR to see the balance.", restano: (r, i) => `${r} left out of ${i}` },
  it: { bonCadeau: "Buono regalo", votreCode: "Il tuo codice", per: "Per", daParteDi: "da parte di", valable: (d) => `Valido fino al ${d}`, senzaScadenza: "Senza scadenza", uso: "Da presentare sul posto, in una o più volte, o da inserire in un ordine online. Inquadra il QR per vedere il saldo.", restano: (r, i) => `Restano ${r} su ${i}` },
  nl: { bonCadeau: "Cadeaubon", votreCode: "Je code", per: "Voor", daParteDi: "van", valable: (d) => `Geldig tot ${d}`, senzaScadenza: "Geen vervaldatum", uso: "Toon hem ter plaatse, in één of meerdere keren, of voer hem in bij een online bestelling. Scan de QR om het saldo te zien.", restano: (r, i) => `Nog ${r} van ${i}` },
  es: { bonCadeau: "Tarjeta regalo", votreCode: "Tu código", per: "Para", daParteDi: "de parte de", valable: (d) => `Válida hasta el ${d}`, senzaScadenza: "Sin fecha de caducidad", uso: "Preséntala en el local, en una o varias veces, o introdúcela en un pedido online. Escanea el QR para ver el saldo.", restano: (r, i) => `Quedan ${r} de ${i}` },
};

export interface TestiRetro {
  titolo: string; indirizzo: string; prenota: string; orari: string; online: string;
  giorni: string[]; // lunedi' → domenica
  tuttiIGiorni: string; chiuso: string;
}
export const TESTI_RETRO: Record<LinguaBon, TestiRetro> = {
  fr: { titolo: "Conditions d'utilisation", indirizzo: "Adresse", prenota: "Réservations", orari: "Horaires", online: "En ligne", giorni: ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"], tuttiIGiorni: "7 jours sur 7", chiuso: "fermé" },
  en: { titolo: "Terms of use", indirizzo: "Address", prenota: "Bookings", orari: "Opening hours", online: "Online", giorni: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], tuttiIGiorni: "Every day", chiuso: "closed" },
  it: { titolo: "Condizioni d'uso", indirizzo: "Indirizzo", prenota: "Prenotazioni", orari: "Orari", online: "Online", giorni: ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"], tuttiIGiorni: "Tutti i giorni", chiuso: "chiuso" },
  nl: { titolo: "Gebruiksvoorwaarden", indirizzo: "Adres", prenota: "Reservaties", orari: "Openingsuren", online: "Online", giorni: ["Ma", "Di", "Wo", "Do", "Vr", "Za", "Zo"], tuttiIGiorni: "Elke dag", chiuso: "gesloten" },
  es: { titolo: "Condiciones de uso", indirizzo: "Dirección", prenota: "Reservas", orari: "Horario", online: "Online", giorni: ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"], tuttiIGiorni: "Todos los días", chiuso: "cerrado" },
};

/**
 * LE CONDIZIONI DI BASE, molto generali (Enzo, 17/12/2026: «giusto per»).
 * Il ristoratore le puo' sostituire con le sue in «Vente en ligne»
 * (`gift_shop.conditions`, una per riga). ⚠️ Non sono un parere legale.
 */
export const CONDIZIONI_BASE: Record<LinguaBon, string[]> = {
  fr: [
    "Ce bon cadeau est valable jusqu'à la date indiquée au recto. Passé ce délai, il ne peut plus être utilisé ni remboursé.",
    "Il s'utilise au restaurant, en une ou plusieurs fois : le montant non utilisé reste disponible sur le bon jusqu'à sa date de validité.",
    "Il ne peut pas être échangé contre de l'argent, ni remboursé, même en partie, et aucune monnaie n'est rendue.",
    "Présentez le bon (imprimé ou sur votre téléphone) avant de régler l'addition. Un bon par table, sauf accord du restaurant.",
    "Le bon est au porteur : il n'est ni remplacé ni bloqué en cas de perte, de vol ou de diffusion du code.",
    "Il ne peut pas être revendu. Le restaurant se réserve le droit de refuser un bon falsifié ou déjà utilisé.",
    "Les réservations restent soumises aux disponibilités du restaurant.",
  ],
  en: [
    "This gift card is valid until the date shown on the front. After that date it can no longer be used or refunded.",
    "It can be used at the restaurant, in one or several visits: any unused amount stays on the card until it expires.",
    "It cannot be exchanged for cash or refunded, even in part, and no change is given.",
    "Show the card (printed or on your phone) before paying the bill. One card per table, unless the restaurant agrees otherwise.",
    "The card belongs to whoever holds it: it is not replaced or blocked if lost, stolen or if the code is shared.",
    "It cannot be resold. The restaurant may refuse a forged or already used card.",
    "Bookings remain subject to the restaurant's availability.",
  ],
  it: [
    "Questo buono regalo vale fino alla data indicata sul fronte. Dopo quella data non si può più usare né rimborsare.",
    "Si usa al ristorante, in una o più volte: l'importo non usato resta sul buono fino alla scadenza.",
    "Non si può cambiare in denaro né rimborsare, nemmeno in parte, e non si dà il resto.",
    "Presenta il buono (stampato o sul telefono) prima di pagare il conto. Un buono per tavolo, salvo accordo con il ristorante.",
    "Il buono è al portatore: non viene sostituito né bloccato in caso di perdita, furto o diffusione del codice.",
    "Non si può rivendere. Il ristorante può rifiutare un buono falsificato o già usato.",
    "Le prenotazioni restano soggette alla disponibilità del ristorante.",
  ],
  nl: [
    "Deze cadeaubon is geldig tot de datum op de voorkant. Daarna kan hij niet meer gebruikt of terugbetaald worden.",
    "Hij is te gebruiken in het restaurant, in één of meerdere keren: het niet gebruikte bedrag blijft op de bon tot de vervaldatum.",
    "Hij kan niet ingeruild worden voor geld of terugbetaald, ook niet gedeeltelijk, en er wordt geen wisselgeld gegeven.",
    "Toon de bon (afgedrukt of op je telefoon) voor je de rekening betaalt. Eén bon per tafel, tenzij het restaurant akkoord gaat.",
    "De bon is aan toonder: hij wordt niet vervangen of geblokkeerd bij verlies, diefstal of verspreiding van de code.",
    "Hij mag niet doorverkocht worden. Het restaurant mag een vervalste of al gebruikte bon weigeren.",
    "Reservaties blijven afhankelijk van de beschikbaarheid van het restaurant.",
  ],
  es: [
    "Esta tarjeta regalo es válida hasta la fecha indicada en el anverso. Después ya no se puede usar ni reembolsar.",
    "Se usa en el restaurante, en una o varias veces: el importe no usado queda en la tarjeta hasta su caducidad.",
    "No se puede cambiar por dinero ni reembolsar, ni siquiera en parte, y no se devuelve cambio.",
    "Presenta la tarjeta (impresa o en el móvil) antes de pagar la cuenta. Una tarjeta por mesa, salvo acuerdo con el restaurante.",
    "La tarjeta es al portador: no se sustituye ni se bloquea en caso de pérdida, robo o difusión del código.",
    "No se puede revender. El restaurante puede rechazar una tarjeta falsificada o ya usada.",
    "Las reservas quedan sujetas a la disponibilidad del restaurante.",
  ],
};

/** Le condizioni da stampare: quelle del ristoratore (una per riga), o la base. */
export function condizioniDa(scritte: unknown, lang: LinguaBon): string[] {
  const righe = String(scritte ?? "")
    .split(/\r?\n/)
    .map((r) => r.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 10);
  return righe.length ? righe : CONDIZIONI_BASE[lang];
}

export interface RigaOrario {
  day_of_week: number; // 0 = domenica
  lunch_active?: boolean | null; lunch_open?: string | null; lunch_close?: string | null;
  dinner_active?: boolean | null; dinner_open?: string | null; dinner_close?: string | null;
}

const hhmm = (t: string | null | undefined) => String(t ?? "").slice(0, 5);

/** Gli orari di un giorno in una stringa («12:00–14:30 · 18:30–22:30»), "" = chiuso.
 *  Pranzo che finisce quando comincia la cena = una fascia sola. */
function fasceDelGiorno(r: RigaOrario | undefined): string {
  if (!r) return "";
  const f: [string, string][] = [];
  if (r.lunch_active && r.lunch_open && r.lunch_close) f.push([hhmm(r.lunch_open), hhmm(r.lunch_close)]);
  if (r.dinner_active && r.dinner_open && r.dinner_close) f.push([hhmm(r.dinner_open), hhmm(r.dinner_close)]);
  if (f.length === 2 && f[0][1] === f[1][0]) f.splice(0, 2, [f[0][0], f[1][1]]);
  return f.map(([a, b]) => `${a}–${b}`).join(" · ");
}

/**
 * Gli orari della settimana in poche righe, lunedi' per primo: i giorni
 * consecutivi con gli stessi orari stanno insieme («Lun–Ven»), i giorni
 * chiusi si dicono una volta («Dim fermé»). Tutta la settimana uguale =
 * «7 jours sur 7, 12:00–00:00».
 */
export function orariCompatti(righe: RigaOrario[], lang: LinguaBon): string[] {
  const T = TESTI_RETRO[lang];
  const perGiorno = new Map(righe.map((r) => [Number(r.day_of_week), r]));
  const settimana = [1, 2, 3, 4, 5, 6, 0].map((d) => fasceDelGiorno(perGiorno.get(d)));
  if (settimana.every((s) => !s)) return [];
  if (settimana.every((s) => s === settimana[0])) return [`${T.tuttiIGiorni}, ${settimana[0]}`];
  const gruppi: { da: number; a: number; s: string }[] = [];
  settimana.forEach((s, i) => {
    const g = gruppi[gruppi.length - 1];
    if (g && g.s === s && g.a === i - 1) g.a = i;
    else gruppi.push({ da: i, a: i, s });
  });
  return gruppi.map((g) => {
    const giorni = g.da === g.a ? T.giorni[g.da] : `${T.giorni[g.da]}–${T.giorni[g.a]}`;
    return `${giorni} ${g.s || T.chiuso}`;
  });
}

/** Il QR del buono: la pagina del saldo, sul sito del ristorante. */
export function indirizzoSaldo(sito: string, codice: string): string {
  return `${String(sito).replace(/\/$/, "")}/bon?c=${encodeURIComponent(codice)}`;
}

/** Il dominio da stampare («arionbrussels.be»), senza https e senza www. */
export function sitoLeggibile(sito: string): string {
  return String(sito).replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
}
