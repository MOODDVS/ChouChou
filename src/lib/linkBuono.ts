/**
 * IL LINK «BON CADEAU» NEI SITI (28/12/2026). Il sito lo mette nel menu o nel
 * piede (componente `LinkBuono.astro`, o `linkBuono()` per i menu fatti da
 * un elenco). Compare SOLO con la vendita online aperta (accesa nell'admin,
 * con almeno un importo, e Stripe pronto): con la vendita spenta non c'e'
 * niente da comprare, e un link verso una pagina «chiuso» o un 404 non serve.
 *
 * Lo stato e' quello della pagina del buono (`buoniPagina.ts`, cache di
 * 60 s): niente chiamate in piu' a Stripe per ogni pagina del sito.
 */
import { statoPaginaBuono } from "./buoniPagina";
import { PERCORSO_BUONO } from "./marchioBuono";
import { percorsoBuonoPer, testoLinkBuono } from "./linkBuonoRegole";

// ⚠️ `query: "?raw"`: servono solo i nomi dei file (stessa trappola di marchioBuono.ts).
const PAGINE_IN_LINGUA = import.meta.glob(["../pages/*/bon-cadeau.astro", "../pages/*/gift-card.astro"], { query: "?raw", import: "default" });
const nomeBase = PERCORSO_BUONO.replace(/^\//, "");
const LINGUE_CON_PAGINA: string[] = Object.keys(PAGINE_IN_LINGUA)
  .filter((k) => k.endsWith(`/${nomeBase}.astro`))
  .map((k) => k.split("/").slice(-2, -1)[0])
  .filter((l) => /^[a-z]{2}$/.test(l));

export async function linkBuono(request: Request, lang?: string): Promise<{ href: string; testo: string } | null> {
  try {
    if ((await statoPaginaBuono(request)) !== "modulo") return null;
  } catch {
    return null;
  }
  return { href: percorsoBuonoPer(lang, LINGUE_CON_PAGINA, PERCORSO_BUONO), testo: testoLinkBuono(lang) };
}
