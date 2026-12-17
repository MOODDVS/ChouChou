/**
 * LA VENDITA DEI BUONI SUL SITO (17/12/2026) — `src/lib/buoniVendita.ts`.
 *
 * La regola che conta piu' di tutte: IL PREZZO LO DICE IL SERVER. La pagina
 * manda un importo; se non e' fra quelli dell'admin, o fuori dall'importo
 * libero, l'acquisto non parte. E le spese di spedizione vengono dalla
 * configurazione, non dalla richiesta.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFileSync } from "node:fs";
import {
  leggiConfigVendita, validaAcquisto, scadenzaDa, daInviareOra, venditaAperta, CONFIG_VENDITA_BASE,
} from "../src/lib/buoniVendita.ts";

const OGGI = "2026-12-17";
const CFG = leggiConfigVendita({ on: true, amounts: [2500, 5000], free: true, min: 2000, max: 30000, months: 12, ship: true, ship_cents: 490 });
const BASE = { amount_cents: 5000, sender_name: "Sophie", recipient_name: "Julien", buyer_email: "sophie@mail.be" };

test("la configurazione storta torna ai valori di base", () => {
  assert.deepEqual(leggiConfigVendita("non json"), CONFIG_VENDITA_BASE);
  assert.deepEqual(leggiConfigVendita(""), CONFIG_VENDITA_BASE);
  assert.equal(leggiConfigVendita({ on: "si" }).on, false, "acceso solo con true");
  assert.equal(leggiConfigVendita({ months: 7 }).months, 12, "validita' fuori elenco");
  assert.deepEqual(leggiConfigVendita({ amounts: [5000, 2500, 2500, -1, "x", 99999999] }).amounts, [2500, 5000]);
  const inv = leggiConfigVendita({ min: 30000, max: 2000 });
  assert.equal(inv.min, 2000);
  assert.equal(inv.max, 30000);
});

test("spenta, o senza importi, non si vende", () => {
  assert.equal(venditaAperta(leggiConfigVendita({ on: false, amounts: [5000] })), false);
  assert.equal(venditaAperta(leggiConfigVendita({ on: true, amounts: [], free: false })), false);
  assert.equal(validaAcquisto(leggiConfigVendita({ on: false }), BASE, OGGI).errore, "closed");
});

test("il prezzo lo dice il server: importo proposto o dentro i limiti", () => {
  assert.equal(validaAcquisto(CFG, BASE, OGGI).ok, true);
  assert.equal(validaAcquisto(CFG, { ...BASE, amount_cents: 4200 }, OGGI).ok, true, "libero, dentro i limiti");
  assert.equal(validaAcquisto(CFG, { ...BASE, amount_cents: 100 }, OGGI).errore, "amount", "sotto il minimo");
  assert.equal(validaAcquisto(CFG, { ...BASE, amount_cents: 50000 }, OGGI).errore, "amount", "sopra il massimo");
  const senzaLibero = leggiConfigVendita({ on: true, amounts: [2500, 5000], free: false });
  assert.equal(validaAcquisto(senzaLibero, { ...BASE, amount_cents: 4200 }, OGGI).errore, "amount");
  assert.equal(validaAcquisto(CFG, { ...BASE, amount_cents: "5000; drop" }, OGGI).errore, "amount");
});

test("le spese di spedizione vengono dalla configurazione, non dalla richiesta", () => {
  const r = validaAcquisto(CFG, { ...BASE, delivery: "post", shipping_cents: 0, ship_address: "Rue Haute 1", ship_zip: "1000", ship_city: "Bruxelles" }, OGGI);
  assert.equal(r.ok, true);
  assert.equal(r.dati.shipping_cents, 490);
  assert.equal(r.dati.totale_cents, 5490);
  const spenta = leggiConfigVendita({ on: true, amounts: [5000], ship: false });
  assert.equal(validaAcquisto(spenta, { ...BASE, delivery: "post" }, OGGI).errore, "ship_off");
  assert.equal(validaAcquisto(CFG, { ...BASE, delivery: "post", ship_address: "Rue Haute 1" }, OGGI).errore, "ship_fields");
});

test("nomi, email e date", () => {
  assert.equal(validaAcquisto(CFG, { ...BASE, recipient_name: " " }, OGGI).errore, "names");
  assert.equal(validaAcquisto(CFG, { ...BASE, buyer_email: "sophie" }, OGGI).errore, "buyer_email");
  const dest = { ...BASE, to: "recipient", recipient_email: "julien@mail.be" };
  assert.equal(validaAcquisto(CFG, { ...dest, recipient_email: "no" }, OGGI).errore, "recipient_email");
  assert.equal(validaAcquisto(CFG, { ...dest, send_at: "2026-12-16" }, OGGI).errore, "date", "nel passato");
  assert.equal(validaAcquisto(CFG, { ...dest, send_at: "2028-01-01" }, OGGI).errore, "date", "troppo lontano");
  assert.equal(validaAcquisto(CFG, { ...dest, send_at: "2026-12-24" }, OGGI).dati.send_at, "2026-12-24");
  assert.equal(validaAcquisto(CFG, { ...dest, send_at: OGGI }, OGGI).dati.send_at, null, "oggi = subito");
  // «A me»: nessun destinatario per e-mail, anche se la pagina ne manda uno.
  const aMe = validaAcquisto(CFG, { ...BASE, to: "me", recipient_email: "julien@mail.be", send_at: "2026-12-24" }, OGGI);
  assert.equal(aMe.dati.recipient_email, null);
  assert.equal(aMe.dati.send_at, null);
});

test("la scadenza: stesso giorno, il 31 diventa l'ultimo del mese", () => {
  assert.equal(scadenzaDa("2026-12-17", 12), "2027-12-17");
  assert.equal(scadenzaDa("2026-08-31", 6), "2027-02-28");
  assert.equal(scadenzaDa("2026-12-17", 0), null);
  assert.equal(validaAcquisto(leggiConfigVendita({ on: true, amounts: [5000], months: 0 }), BASE, OGGI).dati.expires_at, null);
});

test("il regalo parte il suo giorno, dalle 8, una volta sola", () => {
  const b = { recipient_email: "j@m.be", send_at: "2026-12-24", recipient_sent_at: null, paid: true };
  assert.equal(daInviareOra(b, "2026-12-23", 20), false);
  assert.equal(daInviareOra(b, "2026-12-24", 7), false);
  assert.equal(daInviareOra(b, "2026-12-24", 8), true);
  assert.equal(daInviareOra(b, "2026-12-26", 3), true, "giorno passato (cron fermo): parte appena puo'");
  assert.equal(daInviareOra({ ...b, recipient_sent_at: "2026-12-24T08:05:00Z" }, "2026-12-24", 9), false);
  assert.equal(daInviareOra({ ...b, paid: false }, "2026-12-24", 9), false, "non pagato");
  assert.equal(daInviareOra({ ...b, send_at: null }, "2026-12-17", 2), true, "senza giorno: subito");
  assert.equal(daInviareOra({ ...b, recipient_email: null }, "2026-12-24", 9), false);
});

test("il webhook manda le email solo se il buono e' passato a pagato ADESSO", () => {
  // Stripe rimanda lo stesso evento: senza `.select` sull'update il regalo
  // arriverebbe due volte.
  const W = readFileSync("src/pages/api/stripe-webhook.ts", "utf8");
  assert.match(W, /\.eq\("paid", false\)\s*\.select\("id"\)/);
  assert.match(W, /if \(pagato\)[\s\S]{0,80}dopoPagamentoBuono\(giftId\)/);
});

test("l'admin non mostra i carrelli abbandonati", () => {
  const A = readFileSync("src/pages/api/admin/gift-cards.ts", "utf8");
  assert.match(A, /!\(c\.source === "purchase" && c\.paid === false\)/);
});
