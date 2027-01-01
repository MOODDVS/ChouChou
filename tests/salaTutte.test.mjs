// «Toutes» nella sala del banco (30/12/2026): le sale affiancate nella stessa scala.
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFileSync } from "node:fs";
import { pianoVerticale } from "../src/lib/pianoPalmare.ts";
import { adminT, ADMIN_LANG_CODES } from "../src/i18n/admin.ts";

const tav = (id, x, y) => ({ id, name: id, seats: 2, shape: "square", rotation: 0, x, y, w: 100, h: 100 });

test("il contenuto e' la sala col margine, senza l'aria della misura minima", () => {
  const piccola = { zona: "Strada", tavoli: [tav("S1", 0, 0), tav("S2", 0, 200)], area: null, decor: [] };
  const p = pianoVerticale(piccola, { orizzontale: true, minLarghezza: 600, minAltezza: 360, margine: 8 });
  assert.equal(p.larghezza, 600);                 // la tela ha la misura minima…
  assert.deepEqual(p.contenuto, { x: 242, y: 22, w: 116, h: 316 }); // …il contenuto no, ed e' al centro
  // Il tavolo sta dentro il contenuto.
  assert.ok(p.tavoli[0].x >= p.contenuto.x && p.tavoli[0].x + 100 <= p.contenuto.x + p.contenuto.w);
});

test("la sala e il banco sono collegati", () => {
  const salle = readFileSync("src/pages/admin/salle.astro", "utf8");
  const sala = readFileSync("src/pages/admin/sala.astro", "utf8");
  assert.match(salle, /data-cv=\{p\.contenuto/);
  assert.match(salle, /\.pmTutte = mostraTutte/);
  assert.match(salle, /if \(tutte\) disponiTutte\(\);/, "dopo la rilettura di ogni minuto si ritaglia ancora");
  assert.match(sala, /pmTutte\?\.\(true\)/);
  assert.match(sala, /data-tutte=\{t\("sala\.all"\)\}/);
  for (const l of ADMIN_LANG_CODES) assert.notEqual(adminT(l)("sala.all"), "sala.all");
});

test("la versione girata: `ruota` gira anche una sala alta, e il contenuto scambia i lati", () => {
  const alta = { zona: "Strada", tavoli: [tav("S1", 0, 0), tav("S2", 0, 300)], area: null, decor: [] };
  const dritta = pianoVerticale(alta, { orizzontale: true, minLarghezza: 0, minAltezza: 0, margine: 8 });
  const girata = pianoVerticale(alta, { ruota: true, minLarghezza: 0, minAltezza: 0, margine: 8 });
  assert.equal(dritta.ruotata, false);
  assert.equal(girata.ruotata, true);
  assert.equal(girata.contenuto.w, dritta.contenuto.h);
  assert.equal(girata.contenuto.h, dritta.contenuto.w);
  assert.equal(pianoVerticale(alta, { ruota: false }).ruotata, false, "ruota: false non gira mai");
});

test("sotto i 13 pollici il riepilogo e' un cassetto da destra, e un tavolo lo apre", () => {
  const sala = readFileSync("src/pages/admin/sala.astro", "utf8");
  assert.match(sala, /@media \(max-width: 1366px\)/);
  assert.match(sala, /matchMedia\("\(max-width: 1366px\)"\)/, "CSS e script dicono la stessa soglia");
  assert.match(sala, /const apri = \(id: string, nome: string\) => \{\s*if \(!scheda \|\| !id\) return;\s*apriCassetto\(true\);/);
  for (const l of ADMIN_LANG_CODES) assert.notEqual(adminT(l)("sala.panel"), "sala.panel");
});

test("il riepilogo ha una larghezza sola e si entra su «Toutes» (31/12/2026)", () => {
  const sala = readFileSync("src/pages/admin/sala.astro", "utf8");
  assert.match(sala, /--sa-dx: 440px;[^}]*grid-template-columns: minmax\(0, 1fr\) var\(--sa-dx\)/);
  assert.doesNotMatch(sala, /--sa-mappa-w/, "la colonna non si misura piu' sulla sala");
  assert.match(sala, /width: min\(var\(--sa-dx, 440px\)/, "il cassetto ha la stessa larghezza");
  assert.match(sala, /if \(tutteAttiva\) finestra\?\.pmTutte\?\.\(true\);/, "si entra su «Toutes» e ci si resta dopo una ricarica");
  assert.match(sala, /tutteAttiva = false; v\.click\(\)/, "scegliere una sala esce da «Toutes»");
});

test("il «+» della sala: prenotazione o asporto (31/12/2026)", () => {
  const sala = readFileSync("src/pages/admin/sala.astro", "utf8");
  const resa = readFileSync("src/pages/admin/reservations.astro", "utf8");
  assert.match(sala, /class="fab-pill sa-piu"/, "il bottone e' il .fab-pill di tutte le pagine");
  assert.match(sala, /class="st-menu sa-piu-menu"/, "il menu e' lo .st-menu condiviso");
  assert.match(sala, /data-piu="resa"[\s\S]*?\{t\("res\.reservation"\)\}/);
  assert.match(sala, /data-piu="asporto"[\s\S]*?\{t\("sal\.nav\.takeaway"\)\}/);
  assert.match(readFileSync("src/lib/admin/modaliPrenotazione.ts", "utf8"), /cornice\.src = `\/admin\/reservations\?solo=1&\$\{richiesta\}`/, "il modale si apre sopra la pagina");
  assert.match(sala, /apriSolo\("nouvelle=1"\)/);
  const modali = readFileSync("src/lib/admin/modaliPrenotazione.ts", "utf8");
  assert.match(modali, /m\?\.tipo === "rh-resa-solo" && e\.source === cornice\?\.contentWindow/);
  assert.match(sala, /collegaModaliPrenotazione\(\{\s*colonna: \(\) => colResa\?\.contentWindow/);
  assert.match(resa, /window\.parent\.postMessage\(\{ tipo: "rh-resa-solo", salvata: soloSalvata \}, location\.origin\)/);
  assert.match(resa, /gusci\.forEach\(\(g\) => oss\.observe\(g, \{ attributes: true, attributeFilter: \["hidden"\] \}\)\)/, "si chiude quando l'ultimo modale si chiude");
  assert.match(resa, /html\.rh-solo #app/);
  const mw = readFileSync("src/middleware.ts", "utf8");
  assert.match(mw, /\|\| path === "\/admin\/reservations";/, "la pagina Prenotazioni si mette in cornice dallo stesso sito");
  const nav = readFileSync("src/components/admin/AdminNav.astro", "utf8");
  assert.equal((nav.match(/if \(window\.self !== window\.top\) return;/g) ?? []).length, 2, "in cornice niente notifiche doppie");
  assert.match(sala, /scheda\.src = "\/admin\/salle\/order\?asporto=1"/);
  assert.match(sala, /=== "\/admin\/salle\/asporto"\) \{ chiudi\(\); return; \}/, "l'asporto finito richiude il riepilogo");
  // In fondo allo script, dove il modale esiste gia' tutto (nmReseCache).
  const iNuova = resa.indexOf('get("nouvelle") === "1"');
  assert.ok(iNuova > resa.indexOf("const nmReseCache"), "?nouvelle=1 apre il modale solo dopo che esiste");
  assert.match(resa.slice(iNuova, iNuova + 400), /apriModale\(\);/);
});

test("la colonna «telefono» della sala: Résa., Comm., QR (31/12/2026)", () => {
  const sala = readFileSync("src/pages/admin/sala.astro", "utf8");
  const resa = readFileSync("src/pages/admin/reservations.astro", "utf8");
  const ord = readFileSync("src/pages/admin/salle/orders.astro", "utf8");
  const lib = readFileSync("src/lib/admin/ordiniAperti.ts", "utf8");
  assert.match(sala, /src="\/admin\/reservations\?colonna=1"/);
  assert.match(sala, /src="\/admin\/salle\/orders\?banco=1"/);
  assert.match(sala, /src="\/admin\/salle\/orders\?banco=1&qr=1"/);
  assert.match(sala, /src="\/admin\/salle\/asporto\?banco=1"/, "il quarto tab: l'asporto del palmare");
  assert.match(sala, /\{t\("sal\.navb\.takeaway"\)\}<span class="n" data-conta="asporto">/);
  assert.match(sala, /\{t\("nav\.s\.reservations"\)\}/, "le parole corte dell'isola");
  assert.match(sala, /\{t\("nav\.s\.orders"\)\}/);
  const modali = readFileSync("src/lib/admin/modaliPrenotazione.ts", "utf8");
  assert.match(modali, /m\?\.tipo === "rh-colonna" && e\.source === opz\.colonna\(\)/);
  assert.match(modali, /apri\(`resa=\$\{encodeURIComponent/);
  assert.match(modali, /apri\(`modifica=\$\{encodeURIComponent/);
  assert.doesNotMatch(sala, /class="sa-arr"/, "la vecchia lista «Arriving» non c'e' piu'");
  assert.match(resa, /colonna && "rh-colonna"/);
  assert.match(resa, /if \(COLONNA\) allaSala\("dettagli", card\.dataset\.id\)/);
  assert.match(resa, /if \(COLONNA\) \{ allaSala\("modifica", id\); return; \}/);
  assert.match(resa, /data-act="contatto"/);
  assert.match(resa, /import "\.\.\/\.\.\/styles\/tooltip\.css";/);
  assert.ok(resa.indexOf('get("modifica")') > resa.indexOf("const nmReseCache"), "?modifica= apre il modale solo dopo che esiste");
  assert.match(ord, /if \(soloQr\) ordini = ordini\.filter\(\(o\) => o\.qr\);/);
  assert.match(lib, /qr: ordini\.some\(\(o\) => !o\.taken_by_id && !String\(o\.taken_by_name \?\? ""\)\.trim\(\)\)/);
});

test("il palmare ha «Résa.» dopo Salle, coi modali della Sala (1/1/2027)", () => {
  const nav = readFileSync("src/components/admin/PalmareNav.astro", "utf8");
  const iS = nav.indexOf('{ k: "salle"'), iR = nav.indexOf('{ k: "resa"'), iO = nav.indexOf('{ k: "orders"');
  assert.ok(iS > -1 && iS < iR && iR < iO, "Résa. non sta fra Salle e Commandes");
  assert.match(nav, /href: "\/admin\/salle\/reservations"/);
  const pg = readFileSync("src/pages/admin/salle/reservations.astro", "utf8");
  assert.match(pg, /src="\/admin\/reservations\?colonna=1"/);
  assert.match(pg, /collegaModaliPrenotazione\(/);
  assert.match(pg, /apri\("nouvelle=1"\)/);
  assert.match(pg, /<PalmareNav lang=\{lang\} attiva="resa" \/>/);
  // Il «+» e' una classe del palmare, la stessa di Asporto.
  const asp = readFileSync("src/pages/admin/salle/asporto.astro", "utf8");
  assert.match(asp, /class="pal-nuovo"/);
  assert.match(pg, /class="pal-nuovo"/);
  assert.match(readFileSync("src/components/admin/PalmareHead.astro", "utf8"), /\.pal-nuovo \{/);
});

test("la Sala non ricarica le cornici: le rilegge sul posto, niente lampi (1/1/2027)", () => {
  const sala = readFileSync("src/pages/admin/sala.astro", "utf8");
  assert.doesNotMatch(sala, /location\.reload\(\)/, "una cornice della Sala si ricarica ancora: lampo garantito");
  assert.match(sala, /rileggiCornice\(mappa\)/);
  assert.match(sala, /#sa-mappa \{ visibility: hidden; \}/, "la mappa si deve mostrare solo quando e' pronta");
  assert.match(sala, /mappa\?\.classList\.add\("is-pronta"\)/);
  for (const f of ["src/pages/admin/salle.astro", "src/pages/admin/salle/orders.astro", "src/pages/admin/salle/asporto.astro", "src/pages/admin/reservations.astro"]) {
    assert.match(readFileSync(f, "utf8"), /\.rhRileggi = /, `${f} non si fa rileggere sul posto`);
  }
  const res = readFileSync("src/pages/admin/salle/reservations.astro", "utf8");
  assert.doesNotMatch(res, /location\.reload\(\)/);
  const head = readFileSync("src/components/admin/PalmareHead.astro", "utf8");
  // La testa e la barra del palmare non nascono al banco (prima: nascoste dopo il caricamento).
  assert.match(head, /\{banco && <style is:inline nonce=\{nonce\} set:html="\.sal-testa, \.sal-nav \{ display: none !important; \}" \/>\}/);
  // La sala del palmare non si fa vedere dentro la scheda del banco.
  assert.match(head, /f\.id === "sa-tavolo" && \(p === "\/admin\/salle" \|\| p === "\/admin\/salle\/asporto"\)/);
});

test("niente lampi bianchi: le cornici si mostrano solo quando hanno qualcosa da mostrare (1/1/2027)", () => {
  const modali = readFileSync("src/lib/admin/modaliPrenotazione.ts", "utf8");
  assert.match(modali, /background:transparent;visibility:hidden"/, "la cornice del modale nasce visibile: Safari la dipinge di bianco");
  assert.match(modali, /querySelector\("\.md-overlay:not\(\[hidden\]\)"\)/);
  const sala = readFileSync("src/pages/admin/sala.astro", "utf8");
  assert.match(sala, /contentWindow\?\.addEventListener\("pagehide", nascondiScheda\)/, "la scheda che cambia pagina da sola non si nasconde");
});
