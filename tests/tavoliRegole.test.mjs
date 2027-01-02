// Quale tavolo per una prenotazione: perfetti, poi ±1, poi ±2 (Enzo, 2/1/2027).
import { test } from "vitest";
import assert from "node:assert/strict";
import { gradini, gradiniAperti, opzioniTavoli, sceltaValida, statoTavoli, stessiTavoli } from "../src/lib/admin/resa/tavoliRegole.ts";

const T = (id, seats, zone = "Interno") => ({ id, zone, name: id.toUpperCase(), seats });
const SALA = [T("t1", 2), T("t2", 2), T("t3", 2), T("t4", 2), T("f1", 4, "Terrazza"), T("f2", 2, "Terrazza")];
const LEGAMI = { Interno: [["t1", "t2", "t3"]], Terrazza: [["f1", "f2"]] };
const nomi = (g) => g.opzioni.map((o) => o.nomi.join("+"));

test("tavoli soli e pezzi contigui delle catene, una volta sola", () => {
  const o = opzioniTavoli(SALA, { ...LEGAMI, Interno: [["t1", "t2", "t3"], ["t2", "t1"]] });
  assert.deepEqual(o.map((x) => `${x.nomi.join("+")}=${x.posti}`),
    ["T1=2", "T2=2", "T3=2", "T4=2", "F1=4", "F2=2", "T1+T2=4", "T1+T2+T3=6", "T2+T3=4", "F1+F2=6"]);
});

test("un tavolo cancellato spezza la catena: i due ai lati non si toccano", () => {
  const o = opzioniTavoli(SALA.filter((t) => t.id !== "t2"), LEGAMI);
  assert.ok(!o.some((x) => x.nomi.join("+") === "T1+T3"));
});

test("4 persone: prima i perfetti; a ±1 non c'e' niente e si passa a ±2", () => {
  const g = gradini(opzioniTavoli(SALA, LEGAMI), 4);
  assert.deepEqual(g.map((x) => x.distanza), [0, 2]);
  assert.deepEqual(nomi(g[0]), ["F1", "T1+T2", "T2+T3"]);
  assert.deepEqual(nomi(g[1]), ["F1+F2", "T1+T2+T3", "T1", "T2", "T3", "T4", "F2"]);
});

test("3 persone: nessun perfetto, ma il gradino resta (va detto); poi +1 e −1", () => {
  const g = gradini(opzioniTavoli(SALA, LEGAMI), 3);
  assert.deepEqual(g.map((x) => x.distanza), [0, 1]);
  assert.deepEqual(g[0].opzioni, []);
  assert.deepEqual(g[1].opzioni.map((o) => o.posti), [4, 4, 4, 2, 2, 2, 2, 2]);
});

test("all'apertura: i perfetti, o il primo gradino con un tavolo libero", () => {
  const o = opzioniTavoli(SALA, LEGAMI);
  const tutti = () => true;
  assert.equal(gradiniAperti(gradini(o, 4), tutti), 1, "ci sono perfetti: solo quelli");
  assert.equal(gradiniAperti(gradini(o, 3), tutti), 2, "nessun perfetto: subito ±1");
  assert.equal(gradiniAperti(gradini(o, 4), (x) => x.posti !== 4), 2, "perfetti tutti occupati: subito gli altri");
  assert.equal(gradiniAperti(gradini(o, 15), tutti), 1);
});

test("15 persone: niente da proporre, non tutta la sala", () => {
  assert.deepEqual(gradini(opzioniTavoli(SALA, LEGAMI), 15), [{ distanza: 0, opzioni: [] }]);
});

test("occupato, libero fino alle, libero", () => {
  const imp = new Map([["t1", [{ ini: 1200, fin: 1290 }]], ["t2", [{ ini: 1260, fin: 1350 }]]]);
  assert.deepEqual(statoTavoli(["t1"], imp, 1230, 90), { tipo: "occupato" });
  assert.deepEqual(statoTavoli(["t2"], imp, 1230, 90), { tipo: "fino", fino: 1260 });
  assert.deepEqual(statoTavoli(["t3"], imp, 1230, 90), { tipo: "libero" });
  // Uniti, vale il peggiore.
  assert.deepEqual(statoTavoli(["t3", "t2"], imp, 1230, 90), { tipo: "fino", fino: 1260 });
  assert.deepEqual(statoTavoli(["t2", "t1"], imp, 1230, 90), { tipo: "occupato" });
  // Chi se ne va proprio alle 20:30 lascia il tavolo.
  assert.deepEqual(statoTavoli(["t1"], imp, 1290, 90), { tipo: "libero" });
});

test("la scelta a mano resta finche' ha senso", () => {
  const base = { tavoli: [T("t1", 2)], stato: { tipo: "libero" }, zona: "", persone: 3, personeAllora: 3 };
  assert.ok(sceltaValida(base), "in 3 a un tavolo da 2 l'ha deciso chi lavora");
  assert.ok(!sceltaValida({ ...base, persone: 6 }), "da 3 a 6: il tavolo da 2 non basta piu'");
  assert.ok(sceltaValida({ ...base, persone: 2 }));
  assert.ok(!sceltaValida({ ...base, stato: { tipo: "occupato" } }));
  assert.ok(sceltaValida({ ...base, stato: { tipo: "fino", fino: 1 } }));
  assert.ok(!sceltaValida({ ...base, zona: "Terrazza" }), "la sezione e' cambiata");
  assert.ok(!sceltaValida({ ...base, tavoli: [] }), "il tavolo non c'e' piu'");
});

test("l'ordine dei tavoli uniti non conta", () => {
  assert.ok(stessiTavoli(["a", "b"], ["b", "a"]));
  assert.ok(!stessiTavoli(["a"], ["a", "b"]));
});
