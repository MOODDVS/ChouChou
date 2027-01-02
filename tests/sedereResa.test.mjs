// Sedere una prenotazione dal tavolo toccato (31/12/2026, Enzo): la scheda di
// un tavolo libero mostra «Walk-in» e subito le prenotazioni di oggi.
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFileSync } from "node:fs";
import { tavoliPerResa, tavoliLasciati } from "../src/lib/salaInstallaRegole.ts";
import { adminT, ADMIN_LANG_CODES } from "../src/i18n/admin.ts";

const T = (id, seats) => ({ id, name: id, seats });
const tavoli = [T("T1", 2), T("T2", 2), T("T3", 4), T("T4", 4), T("T5", 4), T("T6", 4)];
const catene = [["T1", "T2"], ["T5", "T6"]];

test("il tavolo toccato e' fra i suoi: restano i suoi tavoli", () => {
  const r = tavoliPerResa({ resa: { tavoli: ["T1", "T2"], persone: 4, prenotati: [] }, tavoloId: "T1", tavoli, catene, occupati: [] });
  assert.equal(r.tipo, "suoi");
  assert.deepEqual(r.proposte.map((p) => p.ids), [["T1", "T2"]]);
});

test("ha altri tavoli: il tavolo toccato li sostituisce, i vecchi si lasciano", () => {
  const r = tavoliPerResa({ resa: { tavoli: ["T3"], persone: 4, prenotati: [] }, tavoloId: "T5", tavoli, catene, occupati: [] });
  assert.equal(r.tipo, "sposta");
  assert.deepEqual(r.proposte[0].ids, ["T5"]);
  assert.deepEqual(tavoliLasciati(["T3"], r.proposte[0].ids), ["T3"]);
});

test("senza tavoli: il tavolo toccato o la catena, mai un tavolo preso", () => {
  const r = tavoliPerResa({ resa: { tavoli: [], persone: 7, prenotati: [] }, tavoloId: "T5", tavoli, catene, occupati: [] });
  assert.equal(r.tipo, "nuovi");
  assert.deepEqual(r.proposte[0].ids, ["T5", "T6"]);
  const presa = tavoliPerResa({ resa: { tavoli: [], persone: 7, prenotati: ["T6"] }, tavoloId: "T5", tavoli, catene, occupati: [] });
  assert.ok(presa.proposte.every((p) => !p.ids.includes("T6")), "T6 tenuto da un'altra prenotazione non si propone");
});

test("i suoi tavoli occupati nel frattempo: si propone il tavolo toccato", () => {
  const r = tavoliPerResa({ resa: { tavoli: ["T1", "T2"], persone: 2, prenotati: [] }, tavoloId: "T1", tavoli, catene, occupati: ["T2"] });
  assert.notEqual(r.tipo, "suoi");
});

test("la scheda, l'API e le parole sono collegate", () => {
  const pagina = readFileSync("src/pages/admin/salle/table.astro", "utf8");
  const api = readFileSync("src/pages/api/admin/salle-seat.ts", "utf8");
  const lib = readFileSync("src/lib/admin/installaTavolo.ts", "utf8");
  assert.match(pagina, /id="tb-walkin"/);
  assert.match(pagina, /id="tb-rese"/);
  assert.match(pagina, /\{!datiInst && \(\s*<section class="tb-card">\s*<span class="tb-stato is-libero">/, "«Libre» resta solo senza i dati della sala");
  assert.match(pagina, /azione: "prenotazione", reservation: resa\.id, tables: scelta\.ids/);
  const pross = readFileSync("src/components/admin/ProssimaTavolo.astro", "utf8");
  assert.match(pross, /class="tb-titolo pt-linea">\{t\("sal\.sr\.next"\)\}/);
  assert.match(pross, /<span class="tb-pill is-corallo">\{tavoli\}<\/span>/);
  assert.ok(pagina.indexOf("{datiInst && s.prossima && (") < pagina.indexOf('id="tb-rese"'), "sul tavolo libero la prossima prenotazione sta sopra la lista");
  assert.match(pagina, /\{s\.prossima && !\(libero && datiInst\) && \(/, "e non si ripete in fondo");
  assert.match(pagina, /<ul class="tb-lista-righe">/, "una lista, non card dentro la card");
  // La prossima si tocca nella sua card, e la lista non la ripete (2/1/2027).
  assert.match(pagina, /const altreRese = daSedere\.filter\(\(r\) => r !== resaProssima\)/);
  assert.match(pross, /resa \? <RigaResaTavolo/);
  // Walk-in in basso, sopra la freccia e «Installer» (1/1/2027, Enzo).
  const iAz = pagina.indexOf('<nav class="tb-azioni"');
  assert.ok(iAz > -1 && pagina.indexOf('id="tb-walkin"') > iAz, "Walk-in non sta nella barra in basso");
  assert.ok(pagina.indexOf('id="tb-walkin"') < pagina.indexOf('id="tb-installa"'), "Walk-in sta sopra «Installer»");
  assert.match(pagina, /body\.tb-con-walkin \{ --tb-azioni-h: \d+px; \}/);
  // La testa a sinistra, il tavolo in un rettangolo arrotondato, senza pillola.
  const isola = readFileSync("src/components/admin/IsolaTavolo.astro", "utf8");
  assert.match(isola, /\.tb-isola-box \{[^}]*justify-content: flex-start/);
  assert.match(isola, /padding: 0; border: 0; background: none;/);
  assert.match(isola, /\.tb-bolla \{[^}]*border-radius: 1\dpx/);
  assert.match(api, /body\.azione === "prenotazione"[\s\S]*?siediPrenotazione\(ambito, body\.reservation, body\.tables\)/);
  assert.match(lib, /\.eq\("id", resaId\)\.in\("status", \["pending", "confirmed"\]\)/, "si siede solo una prenotazione ancora da sedere");
  for (const l of ADMIN_LANG_CODES) {
    const t = adminT(l);
    for (const k of ["walkin", "walkinHint", "today", "empty", "late", "change", "planned", "tables", "moveHint", "btn", "next", "gone"]) {
      assert.notEqual(t(`sal.sr.${k}`), `sal.sr.${k}`, `${l}: sal.sr.${k}`);
    }
  }
});
