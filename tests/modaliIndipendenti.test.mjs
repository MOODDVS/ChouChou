/**
 * I MODALI SONO ELEMENTI INDIPENDENTI (Enzo, 1/1/2027, roadmap M12):
 * «da ora in poi i modali saranno elementi indipendenti sempre».
 *
 * Un modale e' un componente col guscio piu' una funzione che lo apre
 * (`lib/admin/modale.ts` spiega la regola). Scritto dentro una pagina, lo
 * puo' aprire solo quella: la seconda che lo vuole deve metterla in una
 * cornice, com'e' successo alla Sala con «Nouvelle réservation».
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const leggi = (f) => readFileSync(f, "utf8");

/** Modali ancora scritti DENTRO una pagina. Qui si toglie, non si aggiunge. */
const DA_CONVERTIRE = {
  "src/pages/admin/agenda.astro": 1,
  "src/pages/admin/assets.astro": 1,
  "src/pages/admin/marketing.astro": 11,
  "src/pages/admin/menu.astro": 6,
  "src/pages/admin/print.astro": 1,
  "src/pages/admin/settings.astro": 5,
  "src/pages/admin/super.astro": 11,
};

function pagine(dir = "src/pages/admin", out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) pagine(p, out);
    else if (p.endsWith(".astro")) out.push(p);
  }
  return out;
}

test("nessun modale nuovo dentro una pagina", () => {
  const trovati = {};
  for (const f of pagine()) {
    const n = (leggi(f).match(/<Modal[\s>]/g) ?? []).length;
    if (n) trovati[f] = n;
  }
  assert.deepEqual(trovati, DA_CONVERTIRE,
    "i modali dentro le pagine sono cambiati. In PIU': il modale va in components/admin/modali, con la sua funzione in lib/admin. In MENO: aggiornare l'elenco.");
});

test("i quattro modali delle prenotazioni: componente + funzione, e nessuna pagina in mezzo", () => {
  const coppie = [
    ["ModalePrenotazione", "m-overlay", "modifica", ["apriNuovaPrenotazione", "modificaPrenotazione"]],
    ["ModaleDettagliPrenotazione", "dt-overlay", "dettagli", ["apriPrenotazione"]],
    ["ModaleEliminaPrenotazione", "rm-overlay", "elimina", ["apriEliminaPrenotazione"]],
    ["ModaleNoShow", "ns-overlay", "noShow", ["apriNoShow"]],
  ];
  const tutti = leggi("src/components/admin/modali/ModaliPrenotazione.astro");
  for (const [comp, id, modulo, funzioni] of coppie) {
    const markup = leggi(`src/components/admin/modali/${comp}.astro`);
    const codice = leggi(`src/lib/admin/resa/${modulo}.ts`);
    assert.match(markup, new RegExp(`<Modal lang=\\{lang\\} id="${id}"`), comp);
    assert.match(markup, /styles\/resa\.css/, `${comp} porta con se' il suo CSS`);
    assert.match(tutti, new RegExp(`<${comp} lang=\\{lang\\} />`));
    assert.match(codice, new RegExp(`getElementById\\("${id}"\\)`));
    assert.match(codice, /collegaChiusura\(/, `${modulo} si chiude come tutti gli altri`);
    assert.match(codice, /mostraModale\(/, `${modulo} si apre come tutti gli altri (col fuoco: dalla Sala, senza, Esc non arriva)`);
    for (const f of funzioni) assert.match(codice, new RegExp(`export (async )?function ${f}\\(`));
    // Ogni id che il modulo cerca esiste nel suo componente (o lo crea lui).
    const cercati = new Set([...codice.matchAll(/(?:getElementById|campo)\("([\w-]+)"\)/g)].map((m) => m[1]));
    for (const c of cercati) {
      assert.ok(markup.includes(`id="${c}"`) || markup.includes(`titleId="${c}"`) || codice.includes(`id="${c}"`), `${modulo}.ts cerca #${c}, che ${comp} non ha`);
    }
    // Una visibilita' sola: `hidden`. Mescolata con style.display, la conferma
    // del prolungamento non compariva piu' dopo la prima apertura.
    if (modulo !== "modifica") assert.doesNotMatch(codice, /style\.display/, modulo);
  }
});

test("il modale dei tavoli: componente + funzione, sopra la prenotazione", () => {
  const markup = leggi("src/components/admin/modali/ModaleTavoli.astro");
  const codice = leggi("src/lib/admin/resa/tavoli.ts");
  assert.match(markup, /<Modal lang=\{lang\} id="tv-overlay"/);
  assert.match(markup, /styles\/tavoli\.css/);
  assert.match(codice, /export function scegliTavolo\(/);
  assert.match(codice, /collegaChiusura\(/);
  assert.match(codice, /mostraModale\(/);
  for (const [, c] of codice.matchAll(/getElementById\("(tv-[\w-]+)"\)/g)) assert.ok(markup.includes(`id="${c}"`), `tavoli.ts cerca #${c}`);
  const tutti = leggi("src/components/admin/modali/ModaliPrenotazione.astro");
  assert.ok(tutti.indexOf("<ModaleTavoli") > tutti.indexOf("<ModalePrenotazione "), "si aprirebbe SOTTO la prenotazione");
});

test("chi usa i modali delle prenotazioni li mette e si iscrive ai cambiamenti", () => {
  for (const f of ["src/pages/admin/reservations.astro", "src/pages/admin/sala.astro", "src/pages/admin/salle/reservations.astro"]) {
    const t = leggi(f);
    assert.match(t, /<ModaliPrenotazione lang=\{lang\} \/>/, f);
    assert.match(t, /quandoPrenotazioniCambiano\(/, f);
    assert.doesNotMatch(t, /solo=1/, `${f} apre ancora un modale in una cornice`);
  }
});

test("i cinque modali degli ordini: componente + funzione, e una visibilita' sola", () => {
  const coppie = [
    ["ModaleOrdine", "nc-overlay", "nuovo", ["apriNuovoOrdine", "modificaOrdine"]],
    ["ModaleRimborso", "rf-overlay", "rimborso", ["apriRimborso"]],
    ["ModaleSupplemento", "sup-overlay", "supplemento", ["apriSupplemento"]],
    ["ModaleRitardo", "rit-overlay", "ritardo", ["apriRitardo"]],
    ["ModaleQrIncasso", "qr-overlay", "qr", ["apriQrIncasso"]],
  ];
  const tutti = leggi("src/components/admin/modali/ModaliOrdine.astro");
  for (const [comp, id, modulo, funzioni] of coppie) {
    const markup = leggi(`src/components/admin/modali/${comp}.astro`);
    const codice = leggi(`src/lib/admin/ordini/${modulo}.ts`);
    assert.match(markup, new RegExp(`<Modal lang=\\{lang\\} id="${id}"`), comp);
    assert.match(markup, /styles\/ordini\.css/, `${comp} porta con se' il suo CSS`);
    assert.match(tutti, new RegExp(`<${comp} lang=\\{lang\\}`));
    assert.match(codice, new RegExp(`getElementById\\("${id}"\\)`));
    assert.match(codice, /collegaChiusura\(/, modulo);
    assert.match(codice, /mostraModale\(/, modulo);
    for (const f of funzioni) assert.match(codice, new RegExp(`export (async )?function ${f}\\(`));
    const cercati = new Set([...codice.matchAll(/getElementById\("([\w-]+)"\)/g)].map((m) => m[1]));
    for (const c of cercati) {
      assert.ok(markup.includes(`id="${c}"`) || markup.includes(`titleId="${c}"`) || codice.includes(`id="${c}"`), `${modulo}.ts cerca #${c}, che ${comp} non ha`);
    }
    // ⚠️ `hidden` e nient'altro: mescolato con lo stile, «+ Commande» non si
    // e' potuto confermare dal 16/12/2026 all'1/1/2027.
    assert.doesNotMatch(codice, /style\.display/, modulo);
    assert.doesNotMatch(markup, /display:\s*none/, comp);
  }
  const pag = leggi("src/pages/admin/orders.astro");
  assert.match(pag, /<ModaliOrdine lang=\{lang\}/);
  assert.match(pag, /quandoOrdiniCambiano\(/);
});

test("i due modali di un cliente: componente + funzione, e si aprono ovunque", () => {
  const coppie = [
    ["ModaleSchedaCliente", "ca-overlay", "scheda", ["apriSchedaCliente"]],
    ["ModaleCliente", "cl-overlay", "modifica", ["apriNuovoCliente", "modificaCliente"]],
  ];
  const tutti = leggi("src/components/admin/modali/ModaliCliente.astro");
  for (const [comp, id, modulo, funzioni] of coppie) {
    const markup = leggi(`src/components/admin/modali/${comp}.astro`);
    const codice = leggi(`src/lib/admin/clienti/${modulo}.ts`);
    assert.match(markup, new RegExp(`<Modal lang=\\{lang\\} id="${id}"`), comp);
    assert.match(markup, /styles\/clienti\.css/, `${comp} porta con se' il suo CSS`);
    assert.match(tutti, new RegExp(`<${comp} lang=\\{lang\\} />`));
    assert.match(codice, new RegExp(`getElementById\\("${id}"\\)`));
    assert.match(codice, /collegaChiusura\(/, modulo);
    assert.match(codice, /mostraModale\(/, modulo);
    for (const f of funzioni) assert.match(codice, new RegExp(`export (async )?function ${f}\\(`));
    for (const [, c] of codice.matchAll(/getElementById\("((?:ca|cl)-[\w-]+)"\)/g)) {
      assert.ok(markup.includes(`id="${c}"`) || markup.includes(`titleId="${c}"`), `${modulo}.ts cerca #${c}, che ${comp} non ha`);
    }
    assert.doesNotMatch(codice, /style\.display/, modulo);
    assert.doesNotMatch(markup, /display:\s*none/, comp);
  }
  // «Libreria» apre ImagePicker: senza, il bottone non farebbe niente.
  assert.match(tutti, /\{libreria && <ImagePicker \/>\}/);
  const pag = leggi("src/pages/admin/clients.astro");
  assert.match(pag, /<ModaliCliente lang=\{lang\}/);
  assert.match(pag, /quandoClientiCambiano\(/);
});

test("chiudere servizi e sezioni: componente + funzione, e niente modali fatti a mano", () => {
  const coppie = [
    ["ModaleServizi", "sv-overlay", "servizi", "apriServizi"],
    ["ModaleSezioni", "zn-overlay", "sezioni", "apriSezioni"],
    ["ModaleImpatto", "im-overlay", "impatto", "chiediImpatto"],
  ];
  const tutti = leggi("src/components/admin/modali/ModaliChiusure.astro");
  for (const [comp, id, modulo, funzione] of coppie) {
    const markup = leggi(`src/components/admin/modali/${comp}.astro`);
    const codice = leggi(`src/lib/admin/resa/${modulo}.ts`);
    assert.match(markup, new RegExp(`<Modal lang=\\{lang\\} id="${id}"`), comp);
    assert.match(markup, /styles\/chiusure\.css/, comp);
    assert.match(tutti, new RegExp(`<${comp} lang=\\{lang\\} />`));
    assert.match(codice, new RegExp(`getElementById\\("${id}"\\)`));
    assert.match(codice, /collegaChiusura\(/, modulo);
    assert.match(codice, /mostraModale\(/, modulo);
    assert.match(codice, new RegExp(`export (async )?function ${funzione}\\(`));
    for (const [, c] of codice.matchAll(/getElementById\("((?:sv|zn|im)-[\w-]+)"\)/g)) assert.ok(markup.includes(`id="${c}"`) || markup.includes(`titleId="${c}"`), `${modulo}.ts cerca #${c}, che ${comp} non ha`);
    assert.doesNotMatch(codice, /style\.(display|cssText)/, modulo);
  }
  // Quello dell'impatto si apre SOPRA quello delle sezioni: va per ultimo.
  assert.ok(tutti.indexOf("<ModaleImpatto") > tutti.indexOf("<ModaleSezioni"));
  // ⚠️ Un modale fatto a mano non ha `<Modal>` e il conto qui sopra non lo vede.
  const pag = leggi("src/pages/admin/reservations.astro");
  assert.doesNotMatch(pag, /position:fixed;inset:0/);
});

test("i modali della Accueil: componente + funzione", () => {
  const coppie = [
    ["ModaleNota", "nt", "nota", "note", ["apriNuovaNota", "modificaNota", "quandoNoteCambiano"]],
    ["ModaleGiorniSpeciali", "evt", "giorniSpeciali", "giorniSpeciali", ["apriGiorniSpeciali"]],
  ];
  const tutti = leggi("src/components/admin/modali/ModaliAccueil.astro");
  for (const [comp, pre, modulo, css, funzioni] of coppie) {
    const markup = leggi(`src/components/admin/modali/${comp}.astro`);
    const codice = leggi(`src/lib/admin/accueil/${modulo}.ts`);
    assert.match(markup, new RegExp(`<Modal lang=\\{lang\\} id="${pre}-overlay"`), comp);
    assert.ok(markup.includes(`styles/${css}.css`), comp);
    assert.match(tutti, new RegExp(`<${comp} lang=\\{lang\\} />`));
    assert.match(codice, /collegaChiusura\(/, modulo);
    assert.match(codice, /mostraModale\(/, modulo);
    for (const f of funzioni) assert.match(codice, new RegExp(`export function ${f}\\(`));
    for (const [, c] of codice.matchAll(new RegExp(`\\("(${pre}-[\\w-]+)"\\)`, "g"))) {
      assert.ok(markup.includes(`id="${c}"`) || markup.includes(`titleId="${c}"`), `${modulo}.ts cerca #${c}, che ${comp} non ha`);
    }
    assert.doesNotMatch(codice, /style\.display/, modulo);
  }
  // ⚠️ `nc-` e' del modale degli ordini: con gli stessi id, i due modali
  // nella stessa pagina si rubavano i campi.
  assert.doesNotMatch(leggi("src/components/admin/modali/ModaleNota.astro"), /"nc-/);
  const home = leggi("src/pages/admin/index.astro");
  assert.match(home, /<ModaliAccueil lang=\{lang\} \/>/);
  assert.match(home, /<ModaliPrenotazione lang=\{lang\} \/>/);
  assert.match(home, /quandoPrenotazioniCambiano\(/, "la colonna non si accorge di una prenotazione modificata");
});

test("gli eventi del locale si RILEGGONO prima di salvarli", () => {
  // Il server salva la lista intera: partendo da una copia vecchia (o vuota,
  // se la prima lettura era fallita) aggiungerne uno cancellava gli altri.
  assert.match(leggi("src/lib/admin/accueil/eventi.ts"),
    /async function cambia[\s\S]{0,120}if \(!\(await caricaEventi\(\)\)\) return false;/);
});

test("la lista si accorge di OGNI modifica, non solo di alcuni campi", () => {
  const t = leggi("src/pages/admin/reservations.astro");
  assert.match(t, /JSON\.stringify\(\[j\.reservations, /);
});
