/**
 * I MODALI DEGLI ORDINI, in un import solo (1/1/2027, roadmap M12).
 *
 *     <ModaliOrdine lang={lang} />
 *     <script>
 *       import { apriNuovoOrdine, quandoOrdiniCambiano } from ".../lib/admin/ordini/modali";
 *       quandoOrdiniCambiano(() => rileggi());    // dopo ogni salvataggio
 *       bottone.addEventListener("click", apriNuovoOrdine);
 *     </script>
 */
export { apriNuovoOrdine, modificaOrdine } from "./nuovo";
export { apriRimborso } from "./rimborso";
export { apriSupplemento } from "./supplemento";
export { apriRitardo } from "./ritardo";
export { apriQrIncasso } from "./qr";
export { quandoOrdiniCambiano } from "./azioni";
export type { Order } from "./tipi";
