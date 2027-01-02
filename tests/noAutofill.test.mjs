// I campi del pannello senza i suggerimenti del browser (Enzo, 2/1/2027).
import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const leggi = (f) => readFileSync(f, "utf8");

test("ogni pagina del pannello e del palmare lo monta; login e password no", () => {
  assert.match(leggi("src/components/admin/AdminHead.astro"), /<NoAutofill \/>/);
  assert.match(leggi("src/components/admin/PalmareHead.astro"), /<AdminHead /);
  // ⚠️ Li' serve il gestore di password.
  for (const f of ["login", "reset-password"]) assert.doesNotMatch(leggi(`src/pages/admin/${f}.astro`), /AdminHead|NoAutofill/, f);
});

test("le password non si toccano, e lo script porta il nonce", () => {
  const t = leggi("src/components/admin/NoAutofill.astro");
  assert.match(t, /<script is:inline nonce=\{nonce\}>/, "senza nonce la CSP dell'admin lo blocca");
  assert.match(t, /TIENI = \/password\|username\|one-time-code\//);
  assert.doesNotMatch(t, /input\[type=password\]/);
});
