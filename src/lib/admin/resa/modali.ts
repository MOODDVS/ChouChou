/**
 * I MODALI DELLE PRENOTAZIONI, in un import solo (1/1/2027, roadmap M12).
 *
 *     ---
 *     import ModaliPrenotazione from ".../components/admin/modali/ModaliPrenotazione.astro";
 *     ---
 *     <ModaliPrenotazione lang={lang} />
 *     <script>
 *       import { apriNuovaPrenotazione, preparaPrenotazioni, quandoPrenotazioniCambiano } from ".../lib/admin/resa/modali";
 *       void preparaPrenotazioni();                     // pronti al primo tocco
 *       quandoPrenotazioniCambiano(() => rileggi());    // dopo ogni salvataggio
 *       bottone.addEventListener("click", () => apriNuovaPrenotazione());
 *     </script>
 */
export { apriNuovaPrenotazione, modificaPrenotazione } from "./modifica";
export { apriPrenotazione } from "./dettagli";
export { apriEliminaPrenotazione } from "./elimina";
export { apriNoShow } from "./noShow";
export { preparaPrenotazioni } from "./dati";
export { quandoPrenotazioniCambiano } from "./azioni";
export type { Resa } from "./tipi";
