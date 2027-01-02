// Il modale «nuova / modifica prenotazione» dell'admin (23/11/2026).
import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const pagina = readFileSync(new URL("../src/lib/admin/resa/modifica.ts", import.meta.url), "utf8");

test("basta il nome: il cognome e' facoltativo", () => {
  assert.match(pagina, /if \(!campo\("m-fname"\)\.value\.trim\(\) && !campo\("m-lname"\)\.value\.trim\(\)\) \{/);
  assert.doesNotMatch(pagina, /if \(!campo\("m-lname"\)\.value\.trim\(\)\) \{\n\s+mMsg\.textContent = tr\("res\.nameRequired"\)/);
});

test("tavoli: la scelta sta nel suo modale, non in una lista sotto gli orari", () => {
  assert.match(pagina, /await scegliTavolo\(\{/);
  assert.doesNotMatch(pagina, /nm-tv"/);
  const markup = readFileSync(new URL("../src/components/admin/modali/ModalePrenotazione.astro", import.meta.url), "utf8");
  // Prima la sezione, poi il tavolo: la sezione decide quali tavoli.
  assert.ok(markup.indexOf('id="nm-tavolo"') > markup.indexOf('id="nm-zones"'));
});

test("si salva col tavolo di quell'ora, non di quella prima", () => {
  assert.match(pagina, /await nmPropostaInArrivo;[\s\S]{0,200}const corpo/);
});
