/** Ogni pagina si apre, senza errori e senza uscire dallo schermo. */
import assert from "node:assert/strict";
export const nome = "Tutte le pagine, su PC, iPad e telefono";
const PAGINE = ["", "/orders", "/reservations", "/clients", "/menu", "/agenda", "/google", "/stats", "/marketing", "/assets", "/print", "/settings", "/sala", "/salle", "/salle/orders", "/salle/reservations", "/salle/asporto"];

export default async function ({ B, apri, passo }) {
  for (const misura of ["pc", "ipad", "telefono"]) {
    const p = await apri({ misura, chi: "super@prova.test" });
    for (const via of [...PAGINE, "/super"]) {
      await passo(`${misura} /admin${via}`, async () => {
        const r = await p.goto(`${B}/admin${via}`, { waitUntil: "load" });
        assert.equal(r.status(), 200);
        assert.equal(new URL(p.url()).pathname, `/admin${via}`, "rimandata altrove");
        await p.waitForTimeout(700);
        // Una pagina piu' larga dello schermo si sposta di lato col dito (la
        // Accueil sul telefono, 1/1/2027).
        const di = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(di <= 1, `la pagina e' piu' larga dello schermo di ${di} px`);
      });
    }
  }
}
