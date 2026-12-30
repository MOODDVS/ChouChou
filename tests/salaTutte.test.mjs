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
