/** La Sala del banco: la piantina, la colonna e il «+», sull'iPad. */
import assert from "node:assert/strict";
export const nome = "Sala del banco";
export default async function ({ B, db, apri, passo }) {
  const p = await apri({ misura: "pc" });
  await p.setViewportSize({ width: 1440, height: 900 });
  const col = p.frameLocator("#sa-resa");

  await passo("si apre con la piantina e la colonna", async () => {
    await p.goto(`${B}/admin/sala`);
    await p.locator("#sa-piu").waitFor();
    await p.waitForTimeout(1500);
  });
  await passo("«+» → Réservation apre il modale sopra la sala, e la colonna si aggiorna", async () => {
    await p.click("#sa-piu"); await p.click('[data-piu="resa"]');
    await p.fill("#m-fname", "Zoe"); await p.fill("#m-tel", "470445566"); await p.keyboard.press("Tab");
    await p.locator(".nm-slot:not([disabled])").last().click();
    await p.click("#m-save");
    await p.locator("#m-overlay").waitFor({ state: "hidden" });
    await col.locator("#rows .res", { hasText: "Zoe" }).waitFor();
    assert.equal((await db.sql("select id from reservations where first_name = 'Zoe'")).length, 1);
  });
  await passo("dalla colonna: dettagli e matita, sopra la sala", async () => {
    await col.locator(".res", { hasText: "Zoe" }).locator(".r-name").click();
    await p.locator("#dt-overlay").waitFor(); await p.keyboard.press("Escape");
    await col.locator(".res", { hasText: "Zoe" }).locator(".b-edit").click();
    await p.locator("#m-overlay").waitFor(); await p.keyboard.press("Escape");
    await p.locator("#m-overlay").waitFor({ state: "hidden" });
  });
}
