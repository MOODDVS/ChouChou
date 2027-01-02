/** Il cliente prenota dal sito, cambia idea, annulla. */
import assert from "node:assert/strict";
export const nome = "Sito: prenotare";

export default async function ({ B, db, apri, passo }) {
  const p = await apri({ misura: "telefono", chi: null });
  const resa = async () => (await db.sql("select * from reservations where first_name = 'Dora'"))[0];

  await passo("prenotare per domani, in tre", async () => {
    await p.goto(`${B}/reservation-embed`);
    await p.locator("#rw-step1").waitFor();
    await p.click("#rw-dem");
    if (!(await p.locator("#rw-pgrid").isVisible())) await p.click('.rw-acc[data-acc="personnes"] .rw-acc-head');
    await p.locator("#rw-pgrid button", { hasText: /^3$/ }).click();
    await p.waitForTimeout(500);
    if (await p.locator('.rw-acc[data-acc="zone"].is-open').count()) await p.locator("#rw-zones .rw-zone").first().click();
    await p.waitForTimeout(400);
    if (!(await p.locator('.rw-acc[data-acc="heure"].is-open').count())) await p.click('.rw-acc[data-acc="heure"] .rw-acc-head');
    await p.locator("#rw-slots .rw-slot:not(.rw-slot-full)").nth(2).click();
    await p.click("#rw-cta");
    await p.fill("#rw-f-prenom", "Dora"); await p.fill("#rw-f-nom", "Sito");
    await p.fill("#rw-f-tel", "470112233"); await p.fill("#rw-f-email", "dora@prova.test");
    await p.check("#rw-f-terms");
    await p.click("#rw-confirm");
    await p.locator("#rw-step3").waitFor();
    const r = await resa();
    assert.equal(r.people, 3);
    assert.ok(["confirmed", "pending"].includes(r.status));
    assert.ok(r.tables?.length, "nessun tavolo assegnato");
  });
  await passo("guardare molte date non blocca il widget", async () => {
    // Un minuto di curiosita': dal 31/08/2026 dopo quattro date non si
    // prenotava piu' (il limite contava anche le letture).
    for (let i = 0; i < 20; i++) {
      const r = await fetch(`${B}/api/reservation?date=2027-0${1 + (i % 9)}-15`);
      assert.equal(r.status, 200, `alla lettura n. ${i + 1}`);
    }
  });
  await passo("email al cliente e al ristorante", async () => {
    await p.waitForTimeout(600);
    for (const chi of ["dora@prova.test", "cucina@prova.test"]) assert.ok(db.uscite.some((x) => x.verso === "resend" && JSON.stringify(x.corpo).includes(chi)), `niente a ${chi}`);
  });
  await passo("compare nell'admin", async () => {
    const r = await fetch(`${B}/api/admin/reservations?date=${(await resa()).date}`, { headers: { Authorization: `Bearer ${db.sessione("capo@prova.test").access_token}` } });
    assert.ok((await r.json()).reservations.some((x) => x.first_name === "Dora"));
  });
  await passo("modificare dal link dell'email: in cinque", async () => {
    await p.goto(`${B}/reservation-embed?token=${(await resa()).cancel_token}`);
    await p.locator("#rw-step1").waitFor();
    await p.waitForTimeout(800);
    if (!(await p.locator('.rw-acc[data-acc="personnes"].is-open').count())) await p.click('.rw-acc[data-acc="personnes"] .rw-acc-head');
    await p.locator("#rw-pgrid button", { hasText: /^5$/ }).click();
    await p.waitForTimeout(600);
    await p.click("#rw-cta");
    if (!(await p.isChecked("#rw-f-terms"))) await p.check("#rw-f-terms");
    await p.click("#rw-confirm");
    await p.locator("#rw-step3").waitFor();
    assert.equal((await resa()).people, 5);
    assert.equal((await db.sql("select id from reservations where first_name = 'Dora'")).length, 1, "la modifica ha creato una seconda prenotazione");
  });
  await passo("annullare dal link dell'email", async () => {
    await p.goto(`${B}/reservation/cancel?token=${(await resa()).cancel_token}`);
    await p.click("#rw-do-cancel");
    await p.locator("#rw-done-box").waitFor();
    assert.equal((await resa()).status, "cancelled");
  });
}
