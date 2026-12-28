/**
 * IL LINK «BON CADEAU» NEI SITI (28/12/2026) — regole pure, provate da
 * `tests/linkBuono.test.mjs`. Il resto (stato della vendita, pagine del sito)
 * e' in `linkBuono.ts`.
 */

/** Il testo del link nelle lingue dei siti. */
export const TESTO_LINK_BUONO: Record<string, string> = {
  fr: "Bon cadeau",
  en: "Gift card",
  it: "Buono regalo",
  nl: "Cadeaubon",
  es: "Tarjeta regalo",
};

export function testoLinkBuono(lang: string | undefined): string {
  return TESTO_LINK_BUONO[String(lang ?? "")] ?? TESTO_LINK_BUONO.fr;
}

/**
 * L'indirizzo della pagina del buono nella lingua chiesta:
 * - il sito ha la pagina in quella lingua (`/en/bon-cadeau`) → quella;
 * - se no la pagina base (`/bon-cadeau` o `/gift-card`) con `?lang=` (la
 *   pagina base sceglie la lingua da li'); senza lingua, la pagina base.
 */
export function percorsoBuonoPer(lang: string | undefined, localizzate: string[], base: string): string {
  const l = String(lang ?? "").trim().toLowerCase();
  if (!l) return base;
  const nome = base.replace(/^\//, "");
  if (localizzate.includes(l)) return `/${l}/${nome}`;
  return /^[a-z]{2}$/.test(l) ? `${base}?lang=${l}` : base;
}
