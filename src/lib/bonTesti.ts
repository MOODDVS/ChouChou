/**
 * I titoli delle due pagine del buono regalo, per i layout dei siti
 * (`<title>` e descrizione): `/bon-cadeau` (acquisto) e `/bon` (saldo).
 */
export type VistaBon = "acquisto" | "saldo";
const T: Record<VistaBon, Record<string, [string, string]>> = {
  acquisto: {
    fr: ["Bon cadeau", "Offrez un bon cadeau : montant au choix, envoi par e-mail le jour de votre choix ou par la poste."],
    en: ["Gift card", "Give a gift card: any amount, sent by email on the day you choose or by post."],
    it: ["Buono regalo", "Regala un buono: importo a scelta, inviato per e-mail il giorno che vuoi o per posta."],
    nl: ["Cadeaubon", "Schenk een cadeaubon: bedrag naar keuze, per e-mail op de dag van je keuze of per post."],
    es: ["Tarjeta regalo", "Regala una tarjeta: el importe que quieras, por e-mail el día que elijas o por correo."],
  },
  saldo: {
    fr: ["Votre bon cadeau", "Le solde et la validité de votre bon cadeau."],
    en: ["Your gift card", "The balance and validity of your gift card."],
    it: ["Il tuo buono regalo", "Il saldo e la validità del tuo buono regalo."],
    nl: ["Je cadeaubon", "Het saldo en de geldigheid van je cadeaubon."],
    es: ["Tu tarjeta regalo", "El saldo y la validez de tu tarjeta regalo."],
  },
};
export function titoloBon(vista: VistaBon, lang: string, nome = ""): { titolo: string; descrizione: string } {
  const [t, d] = T[vista][lang] ?? T[vista].fr;
  return { titolo: nome ? `${t} — ${nome}` : t, descrizione: d };
}
