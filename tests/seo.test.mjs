/**
 * SEO TECNICO — cio' che il motore consegna ai motori di ricerca.
 *
 * ⚠️ Difetto vero, trovato il 21/09/2026: la sitemap conteneva 15 URL
 * `/admin/` su 29. Ogni cliente stava dicendo a Google «indicizza il mio
 * pannello», e quegli URL rispondono 302 al login. Nessun errore da nessuna
 * parte: una sitemap sbagliata e' un file valido.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { inSitemap, PAGINE_FUORI_SITEMAP } from "../src/lib/seo/sitemapRegole.ts";

const CONFIG = readFileSync("astro.config.mjs", "utf8");
const ROBOTS = readFileSync("public/robots.txt", "utf8");

// Dal FILESYSTEM, non da un elenco scritto a mano: una pagina admin aggiunta
// domani e' coperta da sola, senza che nessuno si ricordi di questo file.
const PAGINE_ADMIN = readdirSync("src/pages/admin")
  .filter((f) => f.endsWith(".astro"))
  .map((f) => (f === "index.astro" ? "/admin/" : `/admin/${f.replace(/\.astro$/, "")}/`));

test("le pagine del pannello esistono davvero (la prova sotto non passa a vuoto)", () => {
  assert.ok(PAGINE_ADMIN.length >= 10, `lette solo ${PAGINE_ADMIN.length} pagine admin`);
});

test("nessuna pagina del pannello finisce in sitemap", () => {
  const dentro = PAGINE_ADMIN.filter((p) => inSitemap(`https://www.esempio.be${p}`));
  assert.deepEqual(dentro, [], "il pannello non e' un sito: 302 al login, e non va in ricerca");
});

test("le pagine pubbliche ci restano", () => {
  // Il filtro deve escludere il pannello, non svuotare la sitemap: e' l'errore
  // gemello, e sarebbe molto piu' grave.
  // ⚠️ `/legal/*` non c'e' piu' (14/11/2026): sono le condizioni di
  // RestoHub, non del ristorante — vedi la prova piu' sotto.
  for (const p of ["/", "/en/", "/menu/", "/contact/", "/reservation/", "/en/reservation/", "/privacy/"]) {
    assert.ok(inSitemap(`https://www.esempio.be${p}`), `${p} e' sparito dalla sitemap`);
  }
});

test("il filtro capisce URL interi e path, con e senza barra finale", () => {
  assert.equal(inSitemap("https://www.esempio.be/admin"), false);
  assert.equal(inSitemap("/admin"), false);
  assert.equal(inSitemap("/admin/"), false);
  assert.equal(inSitemap("/admin/orders/"), false);
  // ⚠️ Confine: un prefisso non e' un pezzo di parola. `/administration` e
  // `/orders` sono pagine pubbliche legittime e devono passare.
  assert.equal(inSitemap("/administration/"), true);
  assert.equal(inSitemap("/order/"), true);
  assert.equal(inSitemap("/reservation/"), true);
});

test("la regola e' agganciata: astro.config usa il filtro", () => {
  // Un modulo di regole che nessuno chiama e' peggio di niente: sembra che il
  // problema sia risolto.
  assert.match(CONFIG, /import \{ inSitemap \} from "\.\/src\/lib\/seo\/sitemapRegole"/);
  // ⚠️ NON si pretende la forma esatta `filter: inSitemap`. L'Huile sur le Feu
  // ha un elenco suo — /boutique, /links, /privacy, /apercu, /legal — ognuna
  // con la sua ragione scritta, e lo COMPONE con le regole del motore:
  //
  //     filter: (page) => inSitemap(page) && !ESCLUSE_CLIENTE.some(…)
  //
  // Pretendere la forma esatta avrebbe costretto quel cliente a rimettere in
  // sitemap pagine che aveva escluso apposta — cioe' a fare peggio per far
  // passare una prova. Qui si verifica che il filtro ci sia e che passi dalle
  // regole del motore; come le compone e' affare suo.
  assert.match(CONFIG, /sitemap\(\{[\s\S]{0,600}?filter:[\s\S]{0,300}?inSitemap/,
    "sitemap() e' nuda, o il suo filtro non passa piu' dalle regole del motore");
});

test("robots.txt chiude il pannello, e non chiude il ristorante", () => {
  // Le due cose vanno insieme: la sitemap dice cosa indicizzare, robots dice
  // cosa non visitare. Con una sola delle due Google arriva lo stesso.
  // ⚠️ Niente `/demo01`: il cliente che lo cancella cancella anche la sua riga
  // in robots.txt, e questa prova gira ANCHE nei repo dei clienti. Un'eccezione
  // morta che li tiene rossi e' gia' successa due volte.
  for (const v of ["/admin", "/reservation-embed", "/reservation-test"]) {
    assert.match(ROBOTS, new RegExp(`^Disallow: ${v}\\b`, "m"),
      `robots.txt non esclude ${v}, che la sitemap tiene gia' fuori`);
  }
  // ⚠️ L'errore gemello, e sarebbe peggio del guasto che stiamo chiudendo:
  // `/order/cancel` e `/reservation/cancel` stanno fuori dalla sitemap, ma
  // `Disallow: /order` spegnerebbe la pagina d'ordine del ristorante e
  // `Disallow: /reservation` quella delle prenotazioni. Un prefisso in
  // robots.txt non ha confini di parola: taglia tutto quello che inizia cosi'.
  for (const v of ["/order", "/reservation", "/menu", "/contact"]) {
    assert.doesNotMatch(ROBOTS, new RegExp(`^Disallow: ${v}\\s*$`, "m"),
      `robots.txt blocca ${v}: e' una pagina pubblica del ristorante`);
  }
  assert.match(ROBOTS, /^Sitemap: /m, "robots.txt non indica piu' dove sta la sitemap");
});

test("robots.txt manda Google sulla sitemap di QUESTO dominio", () => {
  // ⚠️ LA PROVA CHE MANCAVA, e il guasto che non ha trovato.
  // Fino all'11/10/2026 qui sopra si controllava solo che una riga `Sitemap:`
  // ci fosse. C'era: con dentro il segnaposto del motore
  // (`www.dominiocliente.be`). L'Aperitivo e' andato online cosi' — il
  // robots.txt mandava Google a cercare la sitemap di un dominio che non
  // esiste, e il sito non gliene dichiarava nessuna. File valido, nessun
  // errore da nessuna parte, e la riga giusta scritta in SETUP.md.
  // Gli altri sei clienti erano a posto: e' una cosa che si sbaglia una volta
  // su sette, cioe' quella che una prova trova e un occhio no.
  const sito = CONFIG.match(/site:\s*["']([^"']+)["']/)?.[1];
  assert.ok(sito, "astro.config.mjs non dichiara `site`");
  // ⚠️ Nel MOTORE `site` e' `example.com`, perche' il motore non ha un sito:
  // li' le due righe sono due segnaposti e non devono combaciare. Questa
  // prova gira anche nei repo dei clienti, ed e' li' che serve.
  if (new URL(sito).host === "example.com") return;
  const dichiarata = ROBOTS.match(/^Sitemap:\s*(\S+)/m)?.[1];
  assert.ok(dichiarata, "robots.txt non indica dove sta la sitemap");
  assert.equal(
    new URL(dichiarata).host,
    new URL(sito).host,
    `robots.txt manda alla sitemap di ${new URL(dichiarata).host}, ma il sito e' ${new URL(sito).host}`,
  );
});

test("le pagine di ritorno da Stripe restano fuori IN OGNI LINGUA", () => {
  // ⚠️ La proposta diceva di elencare `/order-confirm` e `/en/order-confirm`.
  // Ma L'Huile sur le Feu ha `/it/` e `/nl/`, Educazione Napoletana ha `/it/`:
  // con un elenco di INIZI, due clienti si sarebbero tenuti in sitemap le
  // pagine di ritorno dal pagamento in italiano e in olandese. Il motore non
  // sa quali lingue ha un cliente, e non deve saperlo: guarda l'ultimo pezzo
  // del percorso.
  assert.ok(PAGINE_FUORI_SITEMAP.includes("order-confirm"), "elenco svuotato: la prova passerebbe a vuoto");
  assert.ok(PAGINE_FUORI_SITEMAP.includes("feedback"), "elenco svuotato: la prova passerebbe a vuoto");
  for (const p of [
    "/order-confirm/", "/en/order-confirm/", "/it/order-confirm/", "/nl/order-confirm/",
    "/order-cancel/", "/es/order-cancel/", "/404", "/en/404/",
    // ⚠️ Il parere privato: porta noindex e restava in sitemap lo stesso —
    // quattro clienti su quattro (29/09/2026).
    "/feedback/", "/en/feedback/", "/it/feedback/", "/nl/feedback/",
  ]) {
    assert.equal(inSitemap(`https://www.esempio.be${p}`), false, `${p} e' rimasta in sitemap`);
  }
});

test("le pagine di stampa e la pagina del QR restano fuori dalla sitemap", () => {
  // ⚠️ Portano gia' `noindex` tutte e due — una pagina di stampa e' un PDF
  // per la tipografia, `/links` e' la navigazione del sito in un'altra forma
  // per la biografia Instagram — ma ci finivano lo stesso: @astrojs/sitemap
  // unisce le pagine COSTRUITE e TUTTE le rotte di tipo `page`, quindi anche
  // una pagina `prerender = false` entra in sitemap (verificato sulla 3.7.4).
  // Consegnare a Google un indirizzo che poi gli dice di non indicizzare e'
  // l'avviso «Inviata, ma con tag noindex».
  for (const p of [
    "/print/menu/", "/print/setdetable/", "/print/lunch/",
    "/links/", "/en/links/", "/it/links/", "/nl/links/",
    // la carta in foto per i tablet (MenuShowcase, 12/12/2026)
    "/menu-gallery", "/menu-gallery/",
  ]) {
    assert.equal(inSitemap(`https://www.esempio.be${p}`), false, `${p} e' rimasta in sitemap`);
  }
  // ⚠️ Il confine, come per `/administration`: `/printemps` e' una pagina di
  // primavera, non di stampa, e `/linksammlung` non e' `/links`.
  for (const p of ["/printemps/", "/en/printemps/", "/linksammlung/"]) {
    assert.ok(inSitemap(`https://www.esempio.be${p}`), `${p} e' sparita dalla sitemap`);
  }
});

test("un pezzo intero, non «inizia con»", () => {
  // ⚠️ Il confine che rende innocua la regola sopra: una pagina del cliente
  // che si chiama `/order-confirmation` e' una pagina vera, e deve restare.
  for (const p of ["/order-confirmation/", "/order/", "/orders/", "/en/order/", "/404-idee/"]) {
    assert.ok(inSitemap(`https://www.esempio.be${p}`), `${p} e' sparita dalla sitemap`);
  }
});

test("il QR del tavolo, il ritorno dal pagamento al tavolo e le condizioni di RestoHub restano fuori", () => {
  // ⚠️ Trovate nella sitemap di Villa 77, ed erano in quella di ogni cliente
  // (14/11/2026). Nessuna delle tre e' una pagina del ristorante.
  for (const p of ["/table", "/table/", "/paiement/ok/", "/legal/privacy/", "/legal/terms/"]) {
    assert.equal(inSitemap(`https://www.esempio.be${p}`), false, `${p} e' rimasta in sitemap`);
  }
  // Il confine: un prefisso non e' un pezzo di parola.
  for (const p of ["/tables-et-terrasse/", "/legale/", "/paiements-acceptes/"]) {
    assert.equal(inSitemap(`https://www.esempio.be${p}`), true, `${p} e' sparita dalla sitemap`);
  }
});
