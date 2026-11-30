/**
 * TOGLIERE DA UN ORDINE DAL PALMARE — solo meno, mai piu' della partenza.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { righeModificabili, applicaTogli, ordineModificabile, dividiModifica, extraDi, EXTRA_MAX } from "../src/lib/admin/modificaOrdineRegole.ts";
import { readFileSync } from "node:fs";

const ITEMS = [
  { id: "a", name: "Margherita", qty: 2, price_cents: 1000 },
  { id: "note", name: "NOTE CLIENT", qty: 0, price_cents: 0, notes: "senza glutine" },
  { id: "b", name: "Coca", qty: 1, price_cents: 300 },
];

test("le righe vere, con il loro indice", () => {
  assert.deepEqual(righeModificabili(ITEMS).map((r) => [r.i, r.nome, r.qty]), [[0, "Margherita", 2], [2, "Coca", 1]]);
});

test("togliere: la quantita' scende, la riga a zero sparisce, la nota resta", () => {
  const r = applicaTogli(ITEMS, { 0: 1, 2: 0 });
  assert.equal(r.totale, 1000);
  assert.equal(r.vuoto, false);
  assert.equal(r.cambiato, true);
  assert.deepEqual(r.items.map((x) => [x.id, x.qty]), [["a", 1], ["note", 0]]);
});

test("le righe tolte, con la quantita' tolta: il ticket d'annullo della cucina", () => {
  const r = applicaTogli(ITEMS, { 0: 1, 2: 0 });
  assert.deepEqual(r.tolte.map((x) => [x.id, x.qty]), [["a", 1], ["b", 1]]);
  const tutto = applicaTogli(ITEMS, { 0: 0, 2: 0 });
  assert.equal(tutto.vuoto, true);
  assert.deepEqual(tutto.tolte.map((x) => [x.id, x.qty]), [["a", 2], ["b", 1]]);
  assert.deepEqual(applicaTogli(ITEMS, { 0: 2 }).tolte, [], "niente tolto, niente ticket");
});

test("mai piu' della partenza, mai la nota, mai un numero storto", () => {
  assert.equal(applicaTogli(ITEMS, { 0: 3 }), null, "aggiungere passa da un ordine nuovo");
  assert.equal(applicaTogli(ITEMS, { 1: 0 }), null, "la nota non e' una riga");
  assert.equal(applicaTogli(ITEMS, { 0: 1.5 }), null);
  assert.equal(applicaTogli(ITEMS, { 9: 0 }), null);
  assert.equal(applicaTogli(ITEMS, [1]), null);
});

test("tutto a zero: l'ordine e' vuoto (si annulla); niente cambiato: lo dice", () => {
  assert.equal(applicaTogli(ITEMS, { 0: 0, 2: 0 }).vuoto, true);
  assert.equal(applicaTogli(ITEMS, { 0: 2 }).cambiato, false);
});

test("solo un ordine da incassare si tocca dal palmare", () => {
  assert.equal(ordineModificabile({ status: "pending", payment_method: "onsite" }), true);
  assert.equal(ordineModificabile({ status: "paid", payment_method: "cash" }), false);
  assert.equal(ordineModificabile({ status: "pending", payment_method: "tab" }), false);
});

test("aggiungere col +: cio' che supera la partenza diventa un ordine nuovo", () => {
  const items = [
    { id: "a", name: "Margherita", qty: 2, price_cents: 1000, variant: "grande", notes: "ben cotta" },
    { id: "b", name: "Coca", qty: 1, price_cents: 300 },
  ];
  const d = dividiModifica(items, { 0: 3, 1: 0 });
  assert.deepEqual(d.togli, { 0: 2, 1: 0 });
  assert.deepEqual(d.aggiungi, [{ id: "a", qty: 1, variant: "grande", note: "ben cotta" }]);
  assert.equal(dividiModifica(items, { 0: 51 }), null, "un errore di dito non ordina 51 pizze");
  assert.equal(dividiModifica(items, { 5: 1 }), null);
});

/* ============================================================
   IL SUPPLEMENTO DEL CAMERIERE (12/11/2026) — +1 € … +4 € per pezzo
   ============================================================ */

test("il supplemento e' un intero fra 0 e il tetto, il resto vale 0", () => {
  assert.equal(extraDi(200), 200);
  assert.equal(extraDi("300"), 300);
  assert.equal(extraDi(undefined), 0);
  assert.equal(extraDi(-100), 0);
  assert.equal(extraDi("abc"), 0);
  assert.equal(extraDi(99999), EXTRA_MAX);
});

test("una margherita +2 € aggiunta in modifica resta +2 €", () => {
  const items = [{ id: "p1", name: "Margherita", qty: 1, price_cents: 1500, extra_cents: 200, notes: "+ jambon" }];
  const d = dividiModifica(items, { 0: 3 });
  assert.deepEqual(d.aggiungi, [{ id: "p1", qty: 2, note: "+ jambon", extra: 200 }]);
});

test("il palmare manda il supplemento e il server lo mette nel prezzo del pezzo", async () => {
  const pal = readFileSync(new URL("../src/pages/admin/salle/order.astro", import.meta.url), "utf8");
  // Dal 30/11/2026 un − / + che sale di 1 € a tocco, e «Offerto».
  assert.match(pal, /const PASSO_EXTRA = \(\(\) => \{/, "il passo dal menu del cameriere (cookie), 1 € di ripiego");
  assert.match(pal, /extra: \(!r\.offerto && r\.extra\) \|\| undefined, offerto: r\.offerto \|\| undefined/);
  const srv = readFileSync(new URL("../src/lib/admin/ordineCameriere.ts", import.meta.url), "utf8");
  assert.match(srv, /\.\.\.prezziRiga\(riga\.price_cents, r\.extra, r\.offerto === true\),/);
  const { prezziRiga, dividiModifica } = await import("../src/lib/admin/modificaOrdineRegole.ts");
  assert.deepEqual(prezziRiga(1200, 300, false), { price_cents: 1500, extra_cents: 300 });
  assert.deepEqual(prezziRiga(1200, 0, false), { price_cents: 1200 });
  assert.deepEqual(prezziRiga(1200, 300, true), { price_cents: 0, offerto: true, listino_cents: 1200 }, "offerto: niente supplemento");
  assert.deepEqual(prezziRiga(1200, 300, "true"), { price_cents: 1500, extra_cents: 300 }, "solo un vero true");
  // Un piatto offerto aumentato dal palmare resta offerto.
  const d = dividiModifica([{ id: "p1", qty: 1, price_cents: 0, offerto: true, listino_cents: 1200 }], { 0: 2 });
  assert.deepEqual(d.aggiungi, [{ id: "p1", qty: 1, offerto: true }]);
});
