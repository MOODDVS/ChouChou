/**
 * GLI ORDINI NEL BROWSER (1/1/2027, roadmap M12): soldi e ore scritti come li
 * legge il ristorante. Li usano la pagina Commandes e i modali.
 */
import { importoDa } from "../../soldi";
import { LANG, LOC, tr } from "../lingua";

export { LANG, LOC, tr };

/** I soldi scritti: la riga sta in `lib/soldi.ts`, una per tutto il pannello. */
export const euro = (cents: number): string => importoDa(cents, LOC);

/** Il fuso del RISTORANTE: lo dice l'header, o `<ModaliOrdine>` dove l'header
 *  non c'e' (`data-tz`). */
export const TZ_LOCALE = (typeof document === "undefined" ? null : document.querySelector<HTMLElement>("[data-tz]"))?.dataset.tz || "Europe/Brussels";

/** Chiave-giorno (YYYY-MM-DD) di un istante ISO, nel fuso del ristorante. */
export function dayKeyBrussels(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ_LOCALE });
}
/** Ora HH:MM di un istante ISO, nel fuso del ristorante. */
export function oraBrussels(iso: string): string {
  return new Date(iso).toLocaleTimeString(LOC, { timeZone: TZ_LOCALE, hour: "2-digit", minute: "2-digit" });
}
/** «Oggi» al ristorante, non nel browser di chi guarda. */
export const isoOggi = (): string => dayKeyBrussels(new Date().toISOString());
export const isoDomani = (): string => {
  const [y, m, d] = isoOggi().split("-").map(Number);
  const dt = new Date(y, m - 1, d + 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
};
/** «ven. 01/01», da una data YYYY-MM-DD. */
export const fmtGiorno = (iso: string): string => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(LOC, { weekday: "short", day: "2-digit", month: "2-digit" });
};
