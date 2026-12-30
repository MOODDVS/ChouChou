/**
 * LA PAGINA DEGLI ORDINI DEL SITO: c'e' o non c'e' (30/12/2026).
 *
 * Réglages → Commandes → «Commander en ligne» (`orders_online`). Spento, la
 * pagina per ordinare da asporto non esiste: 404 con la pagina 404 del sito,
 * come il buono regalo senza vendita. Le regole qui, senza database.
 *
 * ⚠️ SOLO LA PAGINA PER ORDINARE: `/order`, `/en/order`… e `/commander`.
 * Restano le pagine degli ordini GIA' FATTI — la conferma dopo il pagamento
 * (`/order-confirm`) e l'annullamento dal link dell'email (`/order/cancel`,
 * `/order-cancel`): chi ha ordinato prima dello spegnimento deve poter
 * vedere il suo ordine e annullarlo. E il tavolo (`/table`) ha il suo
 * interruttore.
 */
export const RE_PAGINA_ORDINE = /^\/(?:[a-z]{2}\/)?(?:order|commander)\/?$/;

export function eUnaPaginaOrdine(percorso: string): boolean {
  return RE_PAGINA_ORDINE.test(percorso);
}

export const TESTO_LINK_ORDINE: Record<string, string> = {
  fr: "Commander",
  en: "Order",
  it: "Ordina",
  nl: "Bestellen",
  es: "Pedir",
};

export function testoLinkOrdine(lang: string | undefined): string {
  return TESTO_LINK_ORDINE[String(lang ?? "")] ?? TESTO_LINK_ORDINE.fr;
}

/** `/en/order` se il sito ha la pagina in quella lingua, se no `/order?lang=en`. */
export function percorsoOrdinePer(lang: string | undefined, localizzate: string[], base = "/order"): string {
  const l = String(lang ?? "").trim().toLowerCase();
  if (!l) return base;
  const nome = base.replace(/^\//, "");
  if (localizzate.includes(l)) return `/${l}/${nome}`;
  return /^[a-z]{2}$/.test(l) ? `${base}?lang=${l}` : base;
}
