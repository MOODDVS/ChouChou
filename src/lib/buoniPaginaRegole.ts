/**
 * QUANDO LA PAGINA DEL BUONO REGALO SI VEDE (23/12/2026, Enzo) — le regole
 * pure, senza database (le prova `tests/buoniPagina.test.mjs`).
 *
 * Le pagine sono quelle che ogni sito ha: `/bon-cadeau` (o `/gift-card`, o
 * `/en/bon-cadeau`…) per comprare e `/bon` per il saldo.
 *
 *   - vendita online APERTA (accesa nell'admin, con almeno un importo, e
 *     Stripe pronto)                                      → «modulo»: si compra;
 *   - chiusa, ma con buoni ANCORA VALIDI o EMESSI NELL'ULTIMO ANNO
 *                                                          → «chiuso»: la pagina
 *     resta e dice di chiedere al ristorante (chi ha un buono deve poter
 *     vedere il saldo, chi lo cerca sa dove chiederlo);
 *   - chiusa e nessun buono, o l'ultimo emesso da piu' di un anno e nessuno
 *     ancora valido                                        → «sparita»: 404.
 *
 * Contano solo i buoni PAGATI: un pagamento online lasciato a meta' non e'
 * un buono emesso.
 */

export type StatoPaginaBuono = "modulo" | "chiuso" | "sparita";

/** I percorsi delle pagine del buono, in ogni lingua del sito. */
export const RE_PAGINA_BUONO = /^\/(?:[a-z]{2}\/)?(?:bon-cadeau|gift-card|bon)\/?$/;

export function eUnaPaginaBuono(percorso: string): boolean {
  return RE_PAGINA_BUONO.test(percorso);
}

export function decidiPaginaBuono(s: {
  /** La vendita online e' accesa e si puo' pagare. */
  aperta: boolean;
  /** C'e' almeno un buono pagato, attivo, con saldo e non scaduto. */
  attivi: boolean;
  /** C'e' almeno un buono pagato emesso negli ultimi 12 mesi. */
  recenti: boolean;
}): StatoPaginaBuono {
  if (s.aperta) return "modulo";
  return s.attivi || s.recenti ? "chiuso" : "sparita";
}

/** Lo stesso istante di un anno fa, in ISO (per `created_at >= …`). */
export function unAnnoPrima(adesso: Date): string {
  const d = new Date(adesso.getTime());
  d.setUTCFullYear(d.getUTCFullYear() - 1);
  return d.toISOString();
}
