/**
 * I COLORI DELLA PAGINA DEL BUONO NEL SITO (28/12/2026) — regola pura,
 * provata da `tests/bonAccento.test.mjs`.
 *
 * In modo neutro `BonNelSito` prendeva tutto dall'accento del pannello
 * (`admin_theme.accent`): con un accento nero (Villa 77) la carta e le scelte
 * erano nere. Quando il sito ha `public/bon/bon.json`, i colori del buono
 * sono gia' quelli del sito, scelti per lui:
 *   - carta, importo scelto, bottone «Payer» → `colori.tagliando`, se no `colori.accento`;
 *   - scritte d'accento sulla pagina (occhiello, numeri) → `colori.accento`, se no `colori.tagliando`;
 *   - senza `bon.json` (o con colori non validi) → l'accento del pannello, come prima.
 */
const HEX = /^#[0-9a-f]{6}$/i;

const valido = (v: unknown): string => {
  const s = String(v ?? "").trim();
  return HEX.test(s) ? s : "";
};

export function accentiBuono(colori: Record<string, unknown> | undefined, accentoPannello: string): { carta: string; testo: string } {
  const tagliando = valido(colori?.tagliando);
  const accento = valido(colori?.accento);
  return {
    carta: tagliando || accento || accentoPannello,
    testo: accento || tagliando || accentoPannello,
  };
}
