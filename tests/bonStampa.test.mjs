/**
 * IL BUONO REGALO DA COMPILARE A MANO (21/12/2026) — `lib/bonStampaRegole.ts`
 * e la pagina `/print/bon-cadeau` (Admin → Print).
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFileSync } from "node:fs";
import {
  TAGLIO, TESTI_CARTA, TESTI_RIGHE, CONDIZIONI_CARTA, condizioniCarta, colonneCondizioni, importiCarta, euroCarta, chiaro,
} from "../src/lib/bonStampaRegole.ts";
import { LINGUE_BON } from "../src/lib/bonPdfRegole.ts";
import { derivaPagine } from "../src/lib/admin/printRegole.ts";
import { PRINT_DEFAULTS } from "../src/config/printCatalog.ts";

test("un buono per foglio: 210 × 99 mm al taglio, 3 mm di abbondanza", () => {
  assert.deepEqual({ ...TAGLIO }, { w: 210, h: 99, abbondanza: 3 });
});

test("testi e condizioni di carta in tutte le lingue del buono, la firma alla sesta riga", () => {
  for (const l of LINGUE_BON) {
    assert.ok(TESTI_CARTA[l], l);
    for (const [k, v] of Object.entries(TESTI_CARTA[l])) assert.ok(String(v).trim(), `${l}.${k}`);
    assert.equal(CONDIZIONI_CARTA[l].length, 7, l);
  }
  assert.match(CONDIZIONI_CARTA.fr[5], /signé et cacheté/);
  assert.match(CONDIZIONI_CARTA.en[5], /signed and stamped/);
  // Il buono di carta non si mostra «sul telefono» e non ha un codice da diffondere.
  assert.ok(!CONDIZIONI_CARTA.fr.join(" ").includes("téléphone"));
});

test("le condizioni del ristoratore restano le sue, con la riga della firma in coda", () => {
  assert.deepEqual(condizioniCarta("", "fr"), CONDIZIONI_CARTA.fr);
  const sue = condizioniCarta("- Valable 6 mois\n2) Non cumulable", "fr");
  assert.deepEqual(sue, ["Valable 6 mois", "Non cumulable", CONDIZIONI_CARTA.fr[5]]);
});

test("il retro: lingua dell'admin + inglese, una colonna sola se l'admin e' gia' in inglese", () => {
  assert.deepEqual(colonneCondizioni("", "it").map((c) => c.lang), ["it", "en"]);
  assert.deepEqual(colonneCondizioni("", "en").map((c) => c.lang), ["en"]);
  // Le righe scritte dal ristoratore non si traducono: l'inglese resta quello di base.
  assert.deepEqual(colonneCondizioni("Riga mia", "fr")[1].righe, CONDIZIONI_CARTA.en);
});

test("gli importi da spuntare: quelli della vendita online (max 5), se no 25 → 150", () => {
  assert.deepEqual(importiCarta([]), [2500, 5000, 7500, 10000, 15000]);
  assert.deepEqual(importiCarta([10000, 2500, 2500, 5000]), [2500, 5000, 10000]);
  assert.equal(importiCarta([1, 2, 3, 4, 5, 6, 7]).length, 5);
  assert.equal(euroCarta(2500), "25 €");
  assert.equal(euroCarta(1250), "12,50 €");
});

test("chiaro(): il retro usa il fondo del marchio solo se e' scuro", () => {
  assert.equal(chiaro("#ffffff"), true);
  assert.equal(chiaro("#222d1b"), false);
  assert.equal(chiaro("non un colore"), false);
});

test("il super admin la trova fra le pagine e la aggiunge col suo nome", () => {
  assert.deepEqual(derivaPagine(["/src/pages/print/bon-cadeau.astro"]).map((p) => p.route), ["/print/bon-cadeau"]);
  const b = PRINT_DEFAULTS.find((p) => p.slug === "bon-cadeau");
  assert.equal(b?.route, "/print/bon-cadeau");
  assert.equal(b?.visible, false);
  assert.ok(b?.label && b.meta.format);
});

test("la pagina: formato di stampa, segni di taglio, foto in multiply su un'immagine", () => {
  const s = readFileSync(new URL("../src/pages/print/bon-cadeau.astro", import.meta.url), "utf8");
  assert.match(s, /@page \{ size: \$\{PW\}mm \$\{PH\}mm; margin: 0; \}/);
  assert.match(s, /class="segno o"/);
  // ⚠️ background-blend-mode nel PDF di Chrome si perde: la foto va su un elemento.
  assert.match(s, /mix-blend-mode: multiply/);
  assert.ok(!/background-blend-mode/.test(s.replace(/\/\*[\s\S]*?\*\/|^\s*\*.*$/gm, "")));
});

test("il modulo a righe: le frasi in tutte le lingue, col luogo dal pannello", () => {
  for (const l of LINGUE_BON) {
    const R = TESTI_RIGHE[l];
    for (const k of ["valore", "lettere", "offerto", "da", "regole"]) assert.ok(String(R[k]).trim(), `${l}.${k}`);
    assert.match(R.uso("Chez X", "Rue 1", "+32 2"), /Chez X, Rue 1.*\+32 2/);
    assert.ok(!R.uso("Chez X", "", "").includes("("), l);
  }
});


test("le opzioni del vestito di carta sono nella pagina", () => {
  const s = readFileSync(new URL("../src/pages/print/bon-cadeau.astro", import.meta.url), "utf8");
  for (const k of ["modulo", "cornice", "fotoTagliando", "tagliando", "logoAltezza", "logoRiquadro", "fotoColori", "restohub", "campo"]) assert.ok(s.includes(k), k);
  // Il ritocco di un sito sta nel SUO file, caricato dopo gli stili del motore.
  assert.match(s, /fileDelSito\("bon\/stampa\.css"\)/);
  assert.match(s, /<style id="stampa-sito" set:html=\{stampaCss\} \/>\}\s*<\/body>/);
  // Senza chiavi, il buono di base resta quello di prima (Enzo, 21/12).
  assert.match(s, /\|\| "#fbf8f1"/);
  assert.match(s, /height: 4\.4mm/);
});
