/**
 * I COLORI DELLE PAGINE «VETRINA» DEL MOTORE — la carta in foto
 * (`MenuShowcase.astro`) e il buono regalo (`BonCadeau.astro`).
 *
 * Estratto da MenuShowcase il 17/12/2026, quando la seconda pagina ne ha
 * avuto bisogno: le due pagine si vestono allo stesso modo, dal tema
 * dell'admin (`admin_theme`) o dai colori del sito che le riscrive.
 *
 * ⚠️ I TESTI SU TESTATA E BOTTONI hanno il colore che si legge meglio su quel
 * fondo (chiaro su scuro, scuro su chiaro): il tema dell'admin puo' avere il
 * fondo chiaro e la barra scura (12/12/2026, Arion: lingue illeggibili).
 */
import { coloreTema } from "./brandRegole";

export type ChiaveColore = "bg" | "header" | "card" | "line" | "muted" | "text" | "accent";

const HEX = /^#[0-9a-f]{6}$/i;

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrasto = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
/** Il testo su un fondo: il primo colore proposto che si legge (contrasto
 *  WCAG 4,5:1); se nessuno, il migliore fra quelli e il bianco / il nero. */
export const leggibile = (fondo: string, ...proposte: string[]) =>
  proposte.find((c) => contrasto(fondo, c) >= 4.5) ??
  [...proposte, "#ffffff", "#111111"].reduce((m, c) => (contrasto(fondo, c) > contrasto(fondo, m) ? c : m));

/**
 * Le variabili `--sc-*` da mettere sul `body` (o sul contenitore) della pagina,
 * e il colore della testata (per `theme-color`).
 */
export function stileVetrina(
  tema: Record<string, string>,
  colori: Partial<Record<ChiaveColore, string>>,
  fontTitoli: string,
  fontTesto: string,
): { stile: string; testata: string } {
  const C = (k: ChiaveColore) => (HEX.test(colori[k] ?? "") ? String(colori[k]) : coloreTema(tema, k));
  const stile = [
    `--sc-bg:${C("bg")}`, `--sc-testa:${C("header")}`, `--sc-card:${C("card")}`, `--sc-linea:${C("line")}`,
    `--sc-muto:${C("muted")}`, `--sc-testo:${leggibile(C("bg"), C("text"))}`, `--sc-accento:${C("accent")}`,
    `--sc-testa-testo:${leggibile(C("header"), C("text"), C("accent"))}`,
    `--sc-su-accento:${leggibile(C("accent"), C("bg"), C("header"))}`,
    /* L'accento come TESTO sul fondo (titolo, bottone non scelto): se sul fondo
       si legge poco (oro su chiaro), il colore del testo. */
    `--sc-accento-testo:${contrasto(C("bg"), C("accent")) >= 3 ? C("accent") : leggibile(C("bg"), C("text"))}`,
    `--sc-titoli:${fontTitoli}`, `--sc-font:${fontTesto}`,
  ].join(";");
  return { stile, testata: C("header") };
}
