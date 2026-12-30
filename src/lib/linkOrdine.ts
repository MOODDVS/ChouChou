/**
 * IL LINK «COMMANDER» DEI SITI (30/12/2026): il motore dice solo se c'e' e
 * dove porta; il sito lo disegna (come `linkBuono.ts`). Con gli ordini online
 * spenti (Réglages → Commandes) rende `null`: il bottone non si stampa.
 *
 *   const o = await linkOrdine(Astro.request, lang);
 *   {o && <a href={o.href} class="bt">{o.testo}</a>}
 */
import { ordiniOnlineSulSito } from "./ordiniPagina";
import { percorsoOrdinePer, testoLinkOrdine } from "./ordiniPaginaRegole";

// ⚠️ `query: "?raw"`: servono solo i nomi dei file (stessa trappola di marchioBuono.ts).
const PAGINE_IN_LINGUA = import.meta.glob(["../pages/*/order.astro", "../pages/*/order/index.astro"], { query: "?raw", import: "default" });
const LINGUE_CON_PAGINA: string[] = [...new Set(Object.keys(PAGINE_IN_LINGUA)
  .map((k) => k.replace(/\/index\.astro$/, ".astro").split("/").slice(-2, -1)[0])
  .filter((l) => /^[a-z]{2}$/.test(l)))];

export async function linkOrdine(request: Request, lang?: string): Promise<{ href: string; testo: string } | null> {
  if (!(await ordiniOnlineSulSito(request))) return null;
  return { href: percorsoOrdinePer(lang, LINGUE_CON_PAGINA), testo: testoLinkOrdine(lang) };
}
