/**
 * I MODALI DI UN CLIENTE, in un import solo (1/1/2027, roadmap M12).
 *
 *     <ModaliCliente lang={lang} />
 *     <script>
 *       import { apriSchedaCliente, quandoClientiCambiano } from ".../lib/admin/clienti/modali";
 *       quandoClientiCambiano(() => rileggi());    // dopo ogni salvataggio
 *       riga.addEventListener("click", () => apriSchedaCliente(cliente));
 *     </script>
 */
export { apriSchedaCliente } from "./scheda";
export { apriNuovoCliente, modificaCliente } from "./modifica";
export { quandoClientiCambiano } from "./azioni";
export type { Cliente } from "./dati";
