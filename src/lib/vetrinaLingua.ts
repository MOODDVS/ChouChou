/**
 * LA LINGUA DELLE PAGINE «VETRINA» DEL MOTORE (`/menu-gallery`, `/bon-cadeau`,
 * `/bon`): le lingue pubbliche del pannello, una per indirizzo con `?lang=`.
 * Senza, la lingua predefinita del pannello. Estratta il 17/12/2026.
 */
import { leggiConfig, type Ambito } from "./admin/sede";
import { normalizzaLinguePubbliche } from "./admin/superAdmin";

export type LinguaVetrina = "fr" | "en" | "it" | "nl" | "es";
const NOTE = (x: string): x is LinguaVetrina => ["fr", "en", "it", "nl", "es"].includes(x);

export async function linguaVetrina(ambito: Ambito, url: URL): Promise<{ lang: LinguaVetrina; lingue: LinguaVetrina[] }> {
  let lingue: LinguaVetrina[] = ["fr", "en"];
  let lang: LinguaVetrina = "fr";
  try {
    const { valori } = await leggiConfig(ambito, ["public_languages", "public_lang_default"]);
    const pub = normalizzaLinguePubbliche(valori.get("public_languages") ?? "", valori.get("public_lang_default") ?? "");
    lingue = pub.langs.filter(NOTE);
    if (!lingue.length) lingue = ["fr"];
    lang = NOTE(pub.def) && lingue.includes(pub.def) ? pub.def : lingue[0];
  } catch { /* restano fr/en */ }
  const chiesta = (url.searchParams.get("lang") ?? "").toLowerCase();
  if (NOTE(chiesta) && lingue.includes(chiesta)) lang = chiesta;
  return { lang, lingue };
}

/** L'indirizzo della stessa pagina in un'altra lingua (tiene `sede`, `c`…; toglie i ritorni da Stripe). */
export function indirizzoInLingua(url: URL, l: string): string {
  const u = new URL(url);
  u.searchParams.set("lang", l);
  u.searchParams.delete("merci");
  u.searchParams.delete("annule");
  return `${u.pathname}${u.search}`;
}
