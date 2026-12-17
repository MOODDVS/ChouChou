/**
 * IL PDF DEL BUONO REGALO, fronte e retro (17/12/2026) — `lib/bonPdf.ts`
 * e le sue regole (`lib/bonPdfRegole.ts`).
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { orariCompatti, condizioniDa, CONDIZIONI_BASE, indirizzoSaldo, sitoLeggibile, linguaBon } from "../src/lib/bonPdfRegole.ts";
import { disegnaBuono, formeSvg } from "../src/lib/bonPdf.ts";

const giorno = (d, pranzo, cena) => ({
  day_of_week: d,
  lunch_active: !!pranzo, lunch_open: pranzo?.[0] ?? null, lunch_close: pranzo?.[1] ?? null,
  dinner_active: !!cena, dinner_open: cena?.[0] ?? null, dinner_close: cena?.[1] ?? null,
});

test("gli orari in poche righe, lunedi' per primo", () => {
  // Tutta la settimana uguale, pranzo e cena attaccati: una fascia sola.
  const tutti = [0, 1, 2, 3, 4, 5, 6].map((d) => giorno(d, ["12:00:00", "15:00:00"], ["15:00:00", "24:00:00"]));
  assert.deepEqual(orariCompatti(tutti, "fr"), ["7 jours sur 7, 12:00–24:00"]);
  // Lun-Ven uguali, sabato solo sera, domenica chiusa.
  const sett = [1, 2, 3, 4, 5].map((d) => giorno(d, ["12:00", "14:30"], ["18:30", "22:30"]));
  sett.push(giorno(6, null, ["18:30", "23:00"]), giorno(0, null, null));
  assert.deepEqual(orariCompatti(sett, "fr"), ["Lun–Ven 12:00–14:30 · 18:30–22:30", "Sam 18:30–23:00", "Dim fermé"]);
  assert.deepEqual(orariCompatti([], "fr"), []);
});

test("le condizioni: quelle del ristoratore, se no la base nella lingua dell'admin", () => {
  assert.deepEqual(condizioniDa("", "it"), CONDIZIONI_BASE.it);
  assert.deepEqual(condizioniDa("1. Non valable le dimanche\n- Valable 1 an\n\n", "fr"), ["Non valable le dimanche", "Valable 1 an"]);
  for (const l of ["fr", "en", "it", "nl", "es"]) assert.equal(CONDIZIONI_BASE[l].length, 7, l);
});

test("il QR porta alla pagina del saldo del sito", () => {
  assert.equal(indirizzoSaldo("https://www.arionbrussels.be/", "ARION-7K2P-9QXM"), "https://www.arionbrussels.be/bon?c=ARION-7K2P-9QXM");
  assert.equal(sitoLeggibile("https://www.arionbrussels.be/"), "arionbrussels.be");
  assert.equal(linguaBon("EN"), "en");
  assert.equal(linguaBon("de"), "");
});

test("un logo SVG semplice si legge (tracciati, classi, cerchi)", () => {
  const svg = `<svg viewBox="0 0 10 5"><style>.a{fill:#cda157}</style><path class="a" d="M0,0h5v5h-5z"/><circle cx="7" cy="2" r="1" fill="#fff"/></svg>`;
  const { forme, vb } = formeSvg(svg);
  assert.deepEqual(vb, [0, 0, 10, 5]);
  assert.equal(forme.length, 2);
  assert.equal(forme[0].fill, "#cda157");
  assert.equal(forme[1].fill, "#fff");
});

test("il PDF esce con fronte e retro, anche coi caratteri di base e un messaggio da Word", async () => {
  const bytes = await disegnaBuono({
    buono: { code: "BELLA-7K2P-9QXM", initial_cents: 10000, balance_cents: 6250, expires_at: "2027-12-17", recipient_name: "Zoë", sender_name: "François", message: "“Joyeux anniversaire” — un dîner… pour toi ✨" },
    lang: "fr", langAdmin: "it", condizioni: "",
    risto: { nome: "Bella Napoli", via: "Rue Haute 1", cap: "1000", citta: "Bruxelles", indirizzo: "Rue Haute 1, 1000 Bruxelles", tel: "+32 2 000 00 00", email: "ciao@bella.be", sito: "https://www.bella.be", orari: ["7 jours sur 7, 12:00–24:00"] },
    colori: { fondo: "#0c2a30", pannello: "#04161b", accento: "#cb534d", testo: "#e9efef", muto: "#86a0a4" },
    logoFronte: "", logoRetro: "", font: {}, qr: "https://www.bella.be/bon?c=BELLA-7K2P-9QXM",
  });
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 2);
  const [w, h] = [doc.getPage(0).getWidth(), doc.getPage(0).getHeight()];
  assert.ok(Math.abs(w - 595.27) < 1 && Math.abs(h - 283.46) < 1, `formato ${w}x${h}`);
});

test("il retro e' sempre bianco, e il route usa il disegno nuovo", () => {
  const L = readFileSync("src/lib/bonPdf.ts", "utf8");
  assert.match(L, /RETRO[\s\S]{0,400}color: rgb\(1, 1, 1\)/);
  const R = readFileSync("src/pages/api/bon-pdf.ts", "utf8");
  assert.match(R, /disegnaBuono\(/);
  assert.match(R, /if \(data\.paid === false\)/, "un buono non pagato non ha PDF");
});
