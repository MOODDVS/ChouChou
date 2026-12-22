/**
 * IL BUONO DIGITALE (22/12/2026): la pagina `/print/bon-cadeau?t=<token>`,
 * l'importo in lettere e il PDF chiesto al servizio del VPS.
 */
import assert from "node:assert/strict";
import { test, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { importoInLettere, TESTI_DIGITALE } from "../src/lib/bonStampaRegole.ts";
import { LINGUE_BON } from "../src/lib/bonPdfRegole.ts";
import { pdfDalServizio, SERVIZIO_PDF_BASE } from "../src/lib/pdfServizio.ts";

test("l'importo in lettere nelle cinque lingue (francese del Belgio)", () => {
  const casi = {
    fr: [[2500, "vingt-cinq euros"], [7100, "septante et un euros"], [8000, "quatre-vingts euros"], [9100, "nonante et un euros"], [10000, "cent euros"], [20000, "deux cents euros"], [25000, "deux cent cinquante euros"], [125000, "mille deux cent cinquante euros"], [7550, "septante-cinq euros et cinquante cents"], [100, "un euro"]],
    en: [[2500, "twenty-five euros"], [10000, "one hundred euros"], [15000, "one hundred and fifty euros"], [125000, "one thousand two hundred and fifty euros"]],
    it: [[2100, "ventuno euro"], [2300, "ventitré euro"], [2800, "ventotto euro"], [18000, "centottanta euro"], [200000, "duemila euro"], [100, "un euro"]],
    nl: [[2200, "tweeëntwintig euro"], [2500, "vijfentwintig euro"], [10000, "honderd euro"], [150000, "duizendvijfhonderd euro"]],
    es: [[2100, "veintiún euros"], [10000, "cien euros"], [10100, "ciento un euros"], [50000, "quinientos euros"], [7550, "setenta y cinco euros con cincuenta céntimos"]],
  };
  for (const [l, c] of Object.entries(casi)) for (const [n, atteso] of c) assert.equal(importoInLettere(n, l), atteso, `${l} ${n}`);
  assert.equal(importoInLettere(-1, "fr"), "");
  for (const l of LINGUE_BON) assert.ok(TESTI_DIGITALE[l].scan && TESTI_DIGITALE[l].saldo, l);
});

test("la pagina: con ?t= il buono digitale, al taglio, senza segni", () => {
  const s = readFileSync(new URL("../src/pages/print/bon-cadeau.astro", import.meta.url), "utf8");
  assert.match(s, /searchParams\.get\("t"\)/);
  assert.match(s, /if \(!RE_UUID\.test\(token\)\) return new Response\("Lien invalide", \{ status: 404 \}\)/);
  assert.match(s, /paid === false\) return new Response\("Bon non encore payé", \{ status: 402 \}\)/);
  assert.match(s, /const A = digitale \? 0 : TAGLIO\.abbondanza;/);
  assert.match(s, /\{!digitale && segni\.map/);
  assert.match(s, /class="qr" set:html=\{D\.qr\}/);
});

afterEach(() => { vi.unstubAllGlobals(); delete process.env.PDF_SERVICE_URL; });

test("il PDF dal servizio: solo pagine https, solo un vero PDF, null se qualcosa va storto", async () => {
  assert.equal(SERVIZIO_PDF_BASE, "https://pdf.restohub.cloud");
  assert.equal(await pdfDalServizio("http://localhost:4321/print/bon-cadeau?t=x"), null);
  process.env.PDF_SERVICE_URL = "off";
  assert.equal(await pdfDalServizio("https://www.x.be/print/bon-cadeau?t=x"), null);
  delete process.env.PDF_SERVICE_URL;
  let chiesto = "";
  vi.stubGlobal("fetch", async (u) => { chiesto = String(u); return new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]), { headers: { "content-type": "application/pdf" } }); });
  const ok = await pdfDalServizio("https://www.x.be/print/bon-cadeau?t=abc");
  assert.ok(ok && ok.length === 6);
  assert.equal(chiesto, "https://pdf.restohub.cloud/buono?url=https%3A%2F%2Fwww.x.be%2Fprint%2Fbon-cadeau%3Ft%3Dabc");
  vi.stubGlobal("fetch", async () => new Response("<html>", { headers: { "content-type": "application/pdf" } }));
  assert.equal(await pdfDalServizio("https://www.x.be/print/bon-cadeau?t=abc"), null);
  vi.stubGlobal("fetch", async () => new Response("no", { status: 502 }));
  assert.equal(await pdfDalServizio("https://www.x.be/print/bon-cadeau?t=abc"), null);
  vi.stubGlobal("fetch", async () => { throw new Error("giu'"); });
  assert.equal(await pdfDalServizio("https://www.x.be/print/bon-cadeau?t=abc"), null);
});
