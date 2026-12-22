/**
 * IL BUONO REGALO E' DEL MARCHIO (17/12/2026): si compra una volta e si
 * spende in ogni punto. Il nome sul buono, sulla pagina e su Stripe e'
 * quindi quello del marchio, non della prima sede — a 450 Gradi la pagina
 * diceva «450 Gradi Schaerbeek».
 *
 * - Con piu' sedi: il nome del cliente (`CLIENT.nome`, «450 Gradi»). Il nome
 *   in Réglages e' quello di un punto.
 * - A sede unica: il nome di Réglages → Général, come sempre.
 *
 * E l'INDIRIZZO della pagina: `/gift-card` se il sito ce l'ha (un sito in
 * inglese, 450 Gradi), se no `/bon-cadeau`. Lo si sa al momento della build.
 */
import { CLIENT } from "../config/client";
import { elencoSedi, SEDE_UNICA } from "./admin/sede";
import { datiRistorante } from "./ristorante";

export async function nomeDelMarchio(): Promise<string> {
  try {
    if ((await elencoSedi()).length > 0) return CLIENT.nome;
    return (await datiRistorante(SEDE_UNICA)).nome || CLIENT.nome;
  } catch {
    return CLIENT.nome;
  }
}

// ⚠️ `query: "?raw"` OBBLIGATORIO (22/12/2026, stessa trappola di printRoutes.ts).
// Senza, il glob attaccava `gift-card.astro` (col suo layout) al grafo di ogni
// pagina che importa questo file: su 450 Gradi il CSS della Vetrina finiva
// dentro il buono da stampare (`body { font-family: var(--font-sans) }`, una
// variabile che li' non esiste) e i testi uscivano in Times. Qui servono
// solo i nomi dei file.
const PAGINA_INGLESE = import.meta.glob("../pages/gift-card.astro", { query: "?raw", import: "default" });
/** Il percorso della pagina che vende i buoni su questo sito. */
export const PERCORSO_BUONO: string = Object.keys(PAGINA_INGLESE).length ? "/gift-card" : "/bon-cadeau";
