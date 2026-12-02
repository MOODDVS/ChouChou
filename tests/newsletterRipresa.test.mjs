/**
 * NEWSLETTER: indirizzi che Resend rifiuta e invio ripreso dopo un arresto
 * (01/12/2026). Il caso vero: Regina, 1690 destinatari, invio fermo a 700
 * per «.nathalie.sauze@hotmail.fr» (Resend rifiuta il lotto intero, 422).
 * Rilanciare mandava la newsletter un'altra volta ai primi 700.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFileSync } from "node:fs";
import { emailInviabile, daInviare, NEWS_GIA_GIORNI } from "../src/lib/newsletterRegole.ts";

test("gli indirizzi che Resend rifiuta", () => {
  for (const e of [".nathalie.sauze@hotmail.fr", "nome.@gmail.com", "a..b@gmail.com", "senza-chiocciola.be", "x@dominio", "x@-dominio.be", "x y@gmail.com"]) {
    assert.equal(emailInviabile(e), false, e);
  }
  for (const e of ["nathalie.sauze@hotmail.fr", "mpreud'homme@his-izz.be", "a+b@sub.dominio.be", "2038.kyo@gmail.com"]) {
    assert.equal(emailInviabile(e), true, e);
  }
});

test("si manda solo a chi manca, e gli indirizzi rotti si saltano", () => {
  const dest = ["a@x.be", ".rotto@x.be", "B@x.be", "c@x.be"];
  const r = daInviare(dest, new Set(["b@x.be"]));
  assert.deepEqual(r.lista, ["a@x.be", "c@x.be"]);
  assert.deepEqual(r.nonValidi, [".rotto@x.be"]);
  assert.equal(r.gia, 1, "maiuscole: B@x.be l'ha gia' ricevuta");
});

test("una newsletter ricorrente (ogni settimana) non si salta", () => {
  assert.ok(NEWS_GIA_GIORNI < 7);
});

test("l'invio legge da Resend chi l'ha ricevuta, e senza risposta non rischia doppioni", () => {
  const s = readFileSync("src/lib/newsletterSend.ts", "utf8");
  assert.match(s, /resend\.emails\.list\(/);
  assert.match(s, /daInviare\(tutti, gia\)/);
  assert.match(s, /if \(gia === null\) \{\s*if \(await giaTentata\(contenuto\.subject\)\)/, "Resend muto dopo un primo invio: ci si ferma");
  // Il lotto rifiutato per un indirizzo si rimanda una email alla volta.
  assert.match(s, /if \(motivo && \/invalid\|validation\/i\.test\(motivo\)\)/);
  assert.match(s, /await resend\.emails\.send\(m\)/);
  assert.match(s, /quota\.total_remaining/, "la quota si conta su chi resta da mandare");
  const q = s.indexOf("dest.length > quota.total_remaining");
  assert.ok(q > s.indexOf("daInviare(tutti, gia)"), "prima si tolgono quelli gia' serviti, poi si guarda la quota");
});
