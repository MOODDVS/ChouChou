/**
 * GLI ACQUISTI PRESSO MOODD (Print, crediti newsletter, buoni stampati) —
 * un'email a contact@restohub.cloud per pagamento, con tutto quello che serve
 * per fare la fattura (01/12/2026).
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFileSync } from "node:fs";
import {
  EMAIL_ACQUISTI, componiAvvisoAcquisto, sezioniAcquisto, indirizzoInRiga, euroAcquisto,
} from "../src/lib/admin/acquistoMooddRegole.ts";

const base = {
  tipo: "print",
  ristorante: "Regina",
  sito: "https://restaurantregina.be",
  societa: { nome: "Regina SRL", via: "Rue de l'Église 1", cap: "1150", citta: "Bruxelles", paese: "BE", iva: "BE0123456789" },
  prodotto: "Flyers A5",
  quantita: 500,
  importoCents: 8900,
  acquirente: "gerant@regina.be",
  pagatore: { nome: "Mario Rossi", azienda: null, email: "gerant@regina.be", telefono: null, indirizzo: { line1: "Rue X 1", postal_code: "1150", city: "Bruxelles", country: "BE" }, iva: [] },
  consegna: { nome: "Regina", indirizzo: { line1: "Rue Y 2", postal_code: "1150", city: "Bruxelles", country: "BE" } },
  stripe: { sessione: "cs_test_1", pagamento: "pi_1", quando: "01/12/2026 10:00" },
};

test("tutto va a contact@restohub.cloud", () => {
  assert.equal(EMAIL_ACQUISTI, "contact@restohub.cloud");
  for (const f of ["src/pages/api/admin/print-order.ts", "src/pages/api/admin/credits.ts", "src/pages/api/admin/gift-cards-shop.ts"]) {
    const src = readFileSync(f, "utf8");
    assert.match(src, /avvisaAcquistoMoodd\(/, `${f} non avvisa`);
    assert.doesNotMatch(src, /enquiries@moodd\.online/, `${f} scrive ancora a enquiries`);
  }
});

test("l'avviso parte solo quando l'ordine passa davvero a «paid» (niente doppie fatture)", () => {
  for (const f of ["src/pages/api/admin/print-order.ts", "src/pages/api/admin/credits.ts", "src/pages/api/admin/gift-cards-shop.ts"]) {
    const src = readFileSync(f, "utf8");
    assert.match(src, /\.eq\("status", "pending"\)\s*\.select\(/, `${f}: l'update deve dire se ha cambiato qualcosa`);
    assert.match(src, /if \((passate\?\.length|fatta)\)/, `${f}: avviso solo se l'ha confermato lui`);
  }
});

test("l'email ha ristorante, societa', acquisto, pagatore, consegna e Stripe", () => {
  const { oggetto, html, testo } = componiAvvisoAcquisto(base);
  assert.equal(oggetto, "Commande Print — Regina · 500× Flyers A5 · 89,00 €");
  for (const s of ["Regina SRL", "BE0123456789", "Rue de l&#39;Église 1, 1150 Bruxelles, BE", "gerant@regina.be", "Mario Rossi", "Rue Y 2, 1150 Bruxelles, BE", "cs_test_1", "pi_1"]) {
    assert.ok(html.includes(s), `manca ${s}`);
  }
  assert.match(testo, /TVA: BE0123456789/);
  assert.match(testo, /LIVRAISON/);
});

test("crediti: niente consegna; societa' mai compilata: «non renseigné», non sparisce", () => {
  const d = { ...base, tipo: "crediti", consegna: null, societa: { nome: "", via: "", cap: "", citta: "", paese: "", iva: "" } };
  const sez = sezioniAcquisto(d);
  assert.ok(!sez.some((s) => s.titolo === "Livraison"));
  const soc = sez.find((s) => s.titolo.startsWith("Société"));
  assert.deepEqual(soc.righe, [["—", "non renseigné"]]);
  assert.match(componiAvvisoAcquisto(d).oggetto, /^Crédits newsletter — /);
});

test("l'HTML del cliente non rompe l'email", () => {
  const d = { ...base, ristorante: "<b>X</b>", pagatore: { ...base.pagatore, nome: "A & B" } };
  const { html } = componiAvvisoAcquisto(d);
  assert.ok(html.includes("&lt;b&gt;X&lt;/b&gt;"));
  assert.ok(html.includes("A &amp; B"));
});

test("indirizzi e importi", () => {
  assert.equal(indirizzoInRiga(null), "");
  assert.equal(indirizzoInRiga({ line1: " Rue 1 ", city: "Liège", country: "BE" }), "Rue 1, Liège, BE");
  assert.equal(euroAcquisto(599), "5,99 €");
});
