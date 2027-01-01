// «Changer d'écran» (31/12/2026, Enzo): Admin, Salle, Terminal.
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFileSync } from "node:fs";
import { schermoDi, puoCambiareSchermo, SCHERMI } from "../src/lib/admin/schermiRegole.ts";
import { adminT, ADMIN_LANG_CODES } from "../src/i18n/admin.ts";

const tutte = ["reservations", "orders", "menu", "settings"];

test("la schermata dal percorso", () => {
  assert.equal(schermoDi("/admin"), "admin");
  assert.equal(schermoDi("/admin/reservations"), "admin");
  assert.equal(schermoDi("/admin/sala"), "sala");
  assert.equal(schermoDi("/admin/salle"), "palmare");
  assert.equal(schermoDi("/admin/salle/table"), "palmare");
  assert.deepEqual(SCHERMI.map((s) => s.href), ["/admin", "/admin/sala", "/admin/salle"]);
});

test("chi puo' cambiare schermata", () => {
  assert.equal(puoCambiareSchermo({ ruolo: "super", tutte }), true);
  assert.equal(puoCambiareSchermo({ ruolo: "admin", tutte }), true);
  assert.equal(puoCambiareSchermo({ ruolo: "palmare", tutte }), false, "il telefono del locale ha solo la sua sala");
  assert.equal(puoCambiareSchermo({ ruolo: "user", pagineUtente: ["reservations"], tutte }), true);
  assert.equal(puoCambiareSchermo({ ruolo: "user", pagineUtente: ["orders"], tutte }), true);
  assert.equal(puoCambiareSchermo({ ruolo: "user", pagineUtente: ["menu"], tutte }), false);
});

test("header, modale e palmare sono collegati", () => {
  const h = readFileSync("src/components/admin/AdminHeader.astro", "utf8");
  const m = readFileSync("src/components/admin/SceltaSchermo.astro", "utf8");
  const p = readFileSync("src/components/admin/PalmareTesta.astro", "utf8");
  assert.match(h, /\{schermi \? \(\s*<button id="sc-btn"/);
  assert.match(h, /\{schermi && <SceltaSchermo \/>\}/);
  assert.match(m, /<Modal id="sc-overlay"/);
  assert.match(m, /cambiaSchermoIntero\(\)/, "il tutto-schermo sta nel modale");
  assert.match(p, /href="\/admin\/sala"/);
  assert.match(p, /\.sal-lingua\[data-lingua\]/, "i link e i passi non cambiano la lingua");
  for (const l of ADMIN_LANG_CODES) {
    const t = adminT(l);
    for (const k of ["hdr.screen", "sc.title", "sc.admin", "sc.adminHint", "sc.sala", "sc.salaHint", "sc.palmare", "sc.palmareHint", "sc.current", "sc.fsHint"]) {
      assert.notEqual(t(k), k, `${l}: ${k}`);
    }
  }
});
