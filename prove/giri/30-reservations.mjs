import assert from "node:assert/strict";
export const nome = "Réservations";
export default async function ({ B, db, apri, passo }) {
  const p = await apri();
  const resa = async (n) => (await db.sql(`select * from reservations where first_name = '${n}'`))[0];
  const card = async (n) => p.locator(`.res[data-id="${(await resa(n)).id}"]`);

  await passo("nuova prenotazione, con tavolo assegnato da sola", async () => {
    await p.goto(`${B}/admin/reservations`);
    await p.click("#fab-add");
    await p.fill("#m-fname", "Ugo"); await p.fill("#m-lname", "Prova");
    await p.fill("#m-email", "ugo@prova.test"); await p.fill("#m-tel", "470112233");
    await p.keyboard.press("Tab");
    await p.locator(".nm-slot:not([disabled])").last().click();
    await p.click("#m-save");
    await p.locator("#m-overlay").waitFor({ state: "hidden" });
    await p.locator("#rows .res", { hasText: "Ugo" }).waitFor();
    const r = await resa("Ugo");
    assert.equal(r.status, "confirmed");
    assert.ok(r.tables?.length, "nessun tavolo assegnato");
  });
  await passo("l'email di conferma parte", async () => {
    await p.waitForTimeout(500);
    assert.ok(db.uscite.some((x) => x.verso === "resend" && JSON.stringify(x.corpo).includes("ugo@prova.test")));
  });
  await passo("modifica: il telefono cambia", async () => {
    await (await card("Ugo")).locator(".b-edit").click();
    await p.fill("#m-tel", "499999999");
    await p.click("#m-save");
    await p.locator("#m-overlay").waitFor({ state: "hidden" });
    assert.match((await resa("Ugo")).phone, /499999999$/);
  });
  await passo("dettagli, e Esc li chiude", async () => {
    await (await card("Ugo")).locator(".r-name").click();
    await p.locator("#dt-overlay").waitFor();
    await p.keyboard.press("Escape");
    await p.locator("#dt-overlay").waitFor({ state: "hidden" });
  });
  await passo("arrivati: lo stato cambia", async () => {
    await (await card("Ugo")).locator('[data-act="status"]').click();
    await p.locator('.st-menu [data-st="seated"] >> visible=true').click();
    await p.waitForTimeout(700);
    assert.equal((await resa("Ugo")).status, "seated");
  });
  await passo("annullare con l'email al cliente", async () => {
    const prima = db.uscite.length;
    await db.esegui("update reservations set status = 'confirmed', seated_at = null where first_name = 'Ugo'");
    await p.reload();
    await (await card("Ugo")).locator(".b-annule").click();
    await p.click("#rm-cancel-email");
    await p.click("#rm-confirm-cancel");
    await p.locator("#rm-overlay").waitFor({ state: "hidden" });
    await p.waitForTimeout(500);
    assert.equal((await resa("Ugo")).status, "cancelled");
    assert.ok(db.uscite.slice(prima).some((x) => JSON.stringify(x.corpo).includes("ugo@prova.test")), "nessuna email di annullo");
  });
  await passo("i modali dei servizi e delle sezioni si aprono", async () => {
    await p.click("#fab-serv"); await p.locator("#sv-overlay").waitFor(); await p.click("#sv-overlay .md-x");
    await p.click("#fab-zone"); await p.locator("#zn-overlay").waitFor(); await p.click("#zn-overlay .md-x");
  });
}
