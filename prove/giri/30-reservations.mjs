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
  await passo("niente tendina del browser sopra la lista dei clienti", async () => {
    await p.click("#fab-add");
    for (const id of ["m-fname", "m-lname", "m-tel", "m-email", "m-notes"]) {
      assert.equal(await p.locator(`#${id}`).getAttribute("autocomplete"), "one-time-code", id);
    }
    // Il nome del campo cambia a ogni tocco: il browser non ritrova cio' che si e' scritto.
    const tocca = async () => { await p.focus("#m-lname"); const n = await p.locator("#m-lname").getAttribute("name"); await p.focus("#m-fname"); return n; };
    assert.notEqual(await tocca(), await tocca());
    // La NOSTRA lista resta.
    await p.locator("#m-fname").pressSequentially("Ug");
    await p.locator("#nm-ta .nm-ta-item", { hasText: "Ugo Prova" }).waitFor();
    await p.keyboard.press("Escape");
    await p.click("#m-overlay .md-x");
    await p.locator("#m-overlay").waitFor({ state: "hidden" });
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
  // Le chiusure si provano su DOMANI: di oggi un servizio puo' essere finito.
  const domani = (await db.sql("select ((now() at time zone '" + process.env.PROVA_FUSO + "')::date + 1)::text d"))[0].d;
  const chiusure = (t, x = "true") => db.sql(`select * from ${t} where date = '${domani}' and ${x}`);

  await passo("chiudere un servizio di domani, e cambiare motivo", async () => {
    await p.click("#fab-serv");
    await p.click("#sv-dem");
    await p.locator('#sv-list .switch:has([data-k="soir"])').click();
    await p.locator('#sv-list .sv-raison[data-k="soir"][data-r="closed"]').click();
    await p.locator("#sv-future .sv-fut-row").first().waitFor();
    await p.locator('#sv-list .sv-raison.is-on[data-r="closed"]').waitFor();
    const c = await chiusure("service_closures");
    assert.deepEqual(c.map((x) => [x.service_key, x.reason]), [["soir", "closed"]]);
  });
  await passo("riaprirlo dal cestino, in due tocchi", async () => {
    await p.locator("#sv-future .sv-fut-x").first().click();
    assert.equal((await chiusure("service_closures")).length, 1);
    await p.locator("#sv-future .sv-fut-x.confirm").click();
    await p.locator("#sv-future .sv-fut-x").waitFor({ state: "detached" });
    assert.equal((await chiusure("service_closures")).length, 0);
  });
  await passo("chiudere una fascia oraria, e riaprirla", async () => {
    await p.locator('#sv-list .sv-fa-add[data-k="soir"]').click();
    await p.click("#sv-list .sv-fa-ok");
    await p.locator("#sv-list .sv-fa-chip").waitFor();
    assert.equal((await chiusure("service_closure_ranges")).length, 1);
    await p.click("#sv-list .sv-fa-x");
    await p.locator("#sv-list .sv-fa-chip").waitFor({ state: "detached" });
    assert.equal((await chiusure("service_closure_ranges")).length, 0);
  });
  await passo("Esc chiude il calendario, poi il modale", async () => {
    await p.click("#sv-datein");
    await p.locator(".dp-panel >> visible=true").waitFor();
    await p.keyboard.press("Escape");
    await p.locator("#sv-overlay").waitFor();
    assert.equal(await p.locator(".dp-panel >> visible=true").count(), 0);
    await p.keyboard.press("Escape");
    await p.locator("#sv-overlay").waitFor({ state: "hidden" });
  });

  await db.esegui(`insert into reservations (date, heure, service_key, people, zone, first_name, last_name, phone, email, lang, status)
    values ('${domani}', '20:00', 'soir', 2, 'Terrazza', 'Ivo', 'Sposta', '1', 'ivo@prova.test', 'fr', 'confirmed'),
           ('${domani}', '20:00', 'soir', 2, 'Terrazza', 'Lea', 'Annulla', '2', 'lea@prova.test', 'fr', 'confirmed')`);
  await passo("chiudere una sezione prenotata: ci si ripensa, e non cambia niente", async () => {
    await p.click("#fab-zone");
    await p.click("#zn-dem");
    await p.locator('#zn-list .switch:has([data-z="Terrazza"])').click();
    await p.locator("#im-overlay").waitFor();
    assert.equal(await p.locator("#im-lista .im-riga").count(), 2);
    await p.keyboard.press("Escape");
    await p.locator("#im-overlay").waitFor({ state: "hidden" });
    assert.ok(await p.locator("#zn-overlay").isVisible(), "Esc ha chiuso anche le sezioni");
    assert.ok(await p.locator('#zn-list [data-z="Terrazza"]').first().isChecked());
    assert.equal((await chiusure("zone_closures")).length, 0);
  });
  await passo("…e poi si chiude: uno si sposta, l'altro si annulla con l'email", async () => {
    await p.locator('#zn-list .switch:has([data-z="Terrazza"])').click();
    await p.locator("#im-overlay").waitFor();
    await p.locator(".im-riga", { hasText: "Lea" }).locator("select").selectOption("cancel");
    await p.click("#im-ok");
    await p.locator("#im-overlay").waitFor({ state: "hidden" });
    await p.locator("#zn-future .sv-fut-row").waitFor();
    assert.equal((await resa("Ivo")).zone, "Sala");
    assert.equal((await resa("Lea")).status, "cancelled");
    assert.ok(db.uscite.some((x) => JSON.stringify(x.corpo).includes("lea@prova.test")), "Lea non lo sa");
    assert.equal((await chiusure("zone_closures")).length, 1);
    await p.click("#zn-overlay .md-x");
  });
  await passo("«fino alla riapertura»: la pillola compare, e la × riapre", async () => {
    await p.click("#fab-zone");
    await p.locator('#zn-list .switch:has([data-z="Terrazza"])').click();
    await p.locator('#zn-list .sv-permbtn[data-pz="Terrazza"]').click();
    await p.locator('#zn-list .sv-permbtn.is-on[data-pz="Terrazza"]').waitFor();
    await p.click("#zn-overlay .md-x");
    await p.locator("#d-closed .d-closed-pill", { hasText: "Terrazza" }).first().waitFor();
    for (let i = 0; i < 2 && (await p.locator("#d-closed .d-closed-x").count()); i++) {
      await p.locator("#d-closed .d-closed-x").first().click();
      await p.waitForTimeout(900);
    }
    assert.equal(await p.locator("#d-closed .d-closed-pill").count(), 0, "la pillola non se ne va");
  });
}
