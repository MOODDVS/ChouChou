import assert from "node:assert/strict";
export const nome = "Clients";
export default async function ({ B, db, apri, passo }) {
  const p = await apri({ misura: "telefono" }); // qui l'interruttore usciva dallo schermo
  const riga = (n) => p.locator("#rows .row", { hasText: n }).first();
  const cli = async (n) => (await db.sql(`select * from clients where name = '${n}'`))[0];

  await passo("nuovo cliente", async () => {
    await p.goto(`${B}/admin/clients`);
    await p.click("#add-btn");
    await p.fill("#cl-fname", "Gina"); await p.fill("#cl-lname", "Prova");
    await p.fill("#cl-email", "gina@prova.test"); await p.fill("#cl-phone", "0470112233");
    await p.click("#cl-save");
    await riga("Gina Prova").waitFor();
    assert.equal((await cli("Gina Prova")).phone, "+32 470112233");
  });
  await passo("modifica: nome, e prenotazioni bloccate dal telefono", async () => {
    await riga("Gina Prova").locator(".i-edit").click();
    await p.fill("#cl-lname", "Bianchi");
    await p.click("#cl-block-btn");
    await p.click("#cl-save");
    await riga("Gina Bianchi").waitFor();
    assert.equal((await cli("Gina Bianchi")).blocked, true);
  });
  await passo("bloccato, si puo' sbloccare", async () => {
    await riga("Gina Bianchi").locator(".i-edit").click();
    // Il clic da solo non basta: il browser lo raggiungerebbe anche fuori.
    const b = await p.locator("#cl-block-btn").boundingBox(), m = await p.locator("#cl-overlay .md-box").boundingBox();
    assert.ok(b.x + b.width <= m.x + m.width, "l'interruttore esce dal modale");
    await p.click("#cl-block-btn");
    await p.click("#cl-save");
    await p.locator("#cl-overlay").waitFor({ state: "hidden" });
    assert.equal((await cli("Gina Bianchi")).blocked, false);
  });
  await passo("scheda del cliente: newsletter spenta", async () => {
    await riga("Gina Bianchi").locator(".c-nome-txt").click();
    await p.click('[data-aflag="news"]');
    await p.locator('[data-aflag="news"][aria-checked="false"]').waitFor();
    assert.equal((await db.sql("select * from newsletter_optout where email = 'gina@prova.test'")).length, 1);
    await p.keyboard.press("Escape");
  });
  await passo("cestino, in due tocchi", async () => {
    await riga("Gina Bianchi").locator(".i-del").click();
    await riga("Gina Bianchi").locator(".i-del.confirm").click();
    await riga("Gina Bianchi").waitFor({ state: "detached" });
  });
}
