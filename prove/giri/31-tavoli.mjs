import assert from "node:assert/strict";
export const nome = "Réservations, il tavolo";
export default async function ({ B, db, apri, passo }) {
  const p = await apri();
  const nomi = Object.fromEntries((await db.sql("select id, name from restaurant_tables")).map((r) => [r.id, r.name]));
  const tavoli = async (chi) => ((await db.sql(`select tables from reservations where first_name = '${chi}'`))[0].tables ?? []).map((id) => nomi[id]).sort().join("+");
  const riga = () => p.locator("#nm-tavolo .q i").allTextContents();
  const tessere = (sel = ".tv-q") => p.locator(`#tv-lista ${sel} .n`).allTextContents();
  const nuova = async (chi, persone) => {
    await p.goto(`${B}/admin/reservations`);
    await p.click("#fab-add");
    await p.click("#nm-dem");
    await p.fill("#m-fname", chi);
    await p.locator(`#nm-pers .nm-p[data-n="${persone}"]`).click();
  };
  const ora = async (h = "19:00") => {
    await p.locator("#nm-stabs .nm-pill").last().click();
    if (await p.locator(".nm-more .nm-more-ico:not(.is-up)").count()) await p.click(".nm-more");
    await p.click(`.nm-slot[data-h="${h}"]`);
  };
  const salva = async () => {
    await p.click("#m-save");
    await p.locator("#m-overlay").waitFor({ state: "hidden" });
  };

  await passo("scelta l'ora, il tavolo e' gia' assegnato", async () => {
    await nuova("Quattro", 4);
    assert.equal(await p.locator("#nm-tavolo").isVisible(), false, "senza ora non si sa chi e' libero");
    await ora();
    await p.locator("#nm-tavolo .q").waitFor();
    assert.deepEqual(await riga(), ["S2"]);
    // A vista, anche con tutti gli orari aperti.
    await p.waitForTimeout(600);
    const r = await p.locator("#nm-tavolo").boundingBox(), c = await p.locator("#m-overlay .md-foot").boundingBox();
    assert.ok(r.y + r.height <= c.y + 1, "il tavolo e' sotto il bordo del modale");
  });
  await passo("«Changer»: prima solo i perfetti, e un tocco lo cambia", async () => {
    await p.click("#nm-cambia");
    await p.locator("#tv-overlay").waitFor();
    assert.deepEqual((await tessere()).sort(), ["S2", "S3", "T2"]);
    assert.deepEqual(await tessere(".tv-q.is-on"), ["S2"]);
    await p.click("#tv-altri"); // gli altri, a richiesta
    assert.ok((await tessere()).length > 3);
    await p.locator("#tv-lista .tv-q", { hasText: "S3" }).click();
    await p.locator("#tv-overlay").waitFor({ state: "hidden" });
    assert.deepEqual(await riga(), ["S3"]);
    await salva();
    assert.equal(await tavoli("Quattro"), "S3");
  });
  await passo("nessun perfetto: lo dice, e mostra subito quelli a un posto; quello preso e' spento", async () => {
    await nuova("Tre", 3);
    await ora();
    await p.click("#nm-cambia");
    await p.locator("#tv-lista .tv-zero").waitFor();
    assert.deepEqual((await tessere()).sort(), ["S1", "S2", "S3", "T1", "T2"]);
    assert.ok(await p.locator("#tv-lista .tv-q", { hasText: "S3" }).isDisabled(), "S3 e' di Quattro");
    await p.locator('#tv-zone [data-z="Terrazza"]').click();
    await p.locator("#tv-lista .tv-q", { hasText: "T1" }).click();
    await p.locator("#nm-tavolo .tv-d.is-meno").waitFor(); // «−1»: serve una sedia
    await salva();
    assert.equal(await tavoli("Tre"), "T1");
  });
  await passo("due tavoli uniti, a due posti di differenza", async () => {
    await nuova("Otto", 8);
    await ora("15:00");
    await p.click("#nm-cambia");
    // Ne' perfetti ne' a un posto: si aprono da soli quelli a due.
    await p.locator("#tv-lista .tv-q", { hasText: "S1 + S2" }).click();
    await salva();
    assert.equal(await tavoli("Otto"), "S1+S2");
  });
  await passo("modifica: il suo tavolo resta; con piu' persone se ne propone un altro", async () => {
    const [{ d }] = await db.sql("select date::text d from reservations where first_name = 'Tre'");
    await p.goto(`${B}/admin/reservations?date=${d}`);
    await p.locator(".res", { hasText: "Tre" }).locator(".b-edit").click();
    await p.locator("#nm-tavolo .q").waitFor();
    assert.deepEqual(await riga(), ["T1"]);
    await p.locator('#nm-pers .nm-p[data-n="6"]').click();
    await p.locator("#nm-tavolo .q i", { hasText: "S4" }).waitFor();
    await salva();
    assert.equal(await tavoli("Tre"), "S4");
  });
  await passo("Esc chiude i tavoli, non la prenotazione; «senza tavolo» e poi «automatico»", async () => {
    await nuova("Libero", 2);
    await ora();
    await p.click("#nm-cambia");
    await p.keyboard.press("Escape");
    await p.locator("#tv-overlay").waitFor({ state: "hidden" });
    assert.ok(await p.locator("#m-overlay").isVisible());
    await p.click("#nm-cambia"); await p.click("#tv-senza");
    await p.locator("#nm-tavolo .q").waitFor({ state: "detached" });
    await p.click("#nm-cambia"); await p.click("#tv-auto");
    await p.locator("#nm-tavolo .q").waitFor();
    await p.click("#nm-cambia"); await p.click("#tv-senza");
    await salva();
    assert.equal(await tavoli("Libero"), "");
  });
  await passo("attribuzione automatica spenta: il modale propone lo stesso, e salva", async () => {
    await p.route("**/api/admin/tables", async (r) => {
      const risposta = await r.fetch();
      await r.fulfill({ response: risposta, json: { ...(await risposta.json()), auto_tables: false } });
    });
    await nuova("Mano", 2);
    await ora("15:00"); // alle 19:00 i giri di prima possono aver riempito la sala
    await p.locator("#nm-tavolo .q").waitFor();
    const visto = (await riga()).join("+");
    await salva();
    assert.equal(await tavoli("Mano"), visto);
  });
  await db.esegui("delete from reservations where first_name in ('Quattro','Tre','Otto','Libero','Mano')");
}
