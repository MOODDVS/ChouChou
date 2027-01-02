import assert from "node:assert/strict";
export const nome = "Accueil";
export default async function ({ B, db, apri, passo }) {
  const p = await apri();
  const nota = async (x) => (await db.sql(`select * from admin_notes where content = '${x}'`))[0];
  const riga = (x) => p.locator("#notes-preview .np-item", { hasText: x }).first();
  const chiuso = () => p.locator("#nt-overlay").waitFor({ state: "hidden" });
  const fra = async (n) => (await db.sql(`select ((now() at time zone '${process.env.PROVA_FUSO}')::date + ${n})::text d`))[0].d;
  /** Sceglie un giorno nel calendario aperto (puo' essere il mese dopo). */
  const giorno = async (iso) => {
    const c = p.locator(`.dp-panel [data-iso="${iso}"] >> visible=true`);
    if (!(await c.count())) await p.locator('.dp-panel [data-nav="1"] >> visible=true').click();
    await c.click();
  };

  await passo("nuova nota: etichetta scritta a mano, scadenza e ricorrenza", async () => {
    await p.goto(`${B}/admin`);
    await p.click("#notes-add");
    await p.fill("#nt-testo", "Ordinare la farina");
    await p.click('#nt-tags [data-tag="important"]');
    await p.click("#nt-due");
    await giorno(await fra(3));
    await p.fill("#nt-due-ora", "18:30");
    await p.click("#nt-tag-piu");
    // Scritta e non confermata col «+»: salvando vale lo stesso.
    await p.fill("#nt-tag-new", "metro");
    await p.click("#nt-save");
    await chiuso();
    await riga("Ordinare la farina").waitFor();
    const n = await nota("Ordinare la farina");
    assert.deepEqual([...n.tags].sort(), ["important", "metro"]);
    const [ora] = await db.sql(`select to_char(due_at at time zone '${process.env.PROVA_FUSO}', 'YYYY-MM-DD HH24:MI') o from admin_notes where id = '${n.id}'`);
    assert.equal(ora.o, `${await fra(3)} 18:30`);
  });
  await passo("si corregge toccandola, e la scadenza resta quella", async () => {
    await riga("Ordinare la farina").locator(".np-text").click();
    assert.equal(await p.inputValue("#nt-due-ora"), "18:30");
    await p.locator('#nt-tags .nt-tag.is-on[data-tag="metro"]').waitFor();
    await p.fill("#nt-testo", "Ordinare la semola");
    await p.click("#nt-save");
    await chiuso();
    await riga("Ordinare la semola").waitFor();
    assert.equal(await p.locator("#notes-preview .np-item").count(), 1, "la nota corretta si e' raddoppiata");
  });
  await passo("una nota nuova non eredita niente da quella di prima", async () => {
    await p.click("#notes-add");
    assert.equal(await p.inputValue("#nt-testo"), "");
    assert.equal(await p.locator("#nt-tags .nt-tag.is-on").count(), 0);
    await p.locator("#nt-quando").waitFor({ state: "hidden" });
    await p.keyboard.press("Escape");
    await chiuso();
  });
  await passo("spuntata, poi cancellata in due tocchi", async () => {
    await riga("Ordinare la semola").locator(".note-check").click();
    await p.locator("#notes-preview .np-item.done").waitFor();
    assert.equal((await nota("Ordinare la semola")).done, true);
    await riga("Ordinare la semola").locator(".note-del").click();
    await riga("Ordinare la semola").locator(".note-del.confirm").click();
    await riga("Ordinare la semola").waitFor({ state: "detached" });
    assert.equal(await nota("Ordinare la semola"), undefined);
  });

  const eventi = async () => JSON.parse((await db.sql("select value from app_config where key = 'custom_events'"))[0]?.value ?? "[]");
  const colonna = (x) => p.locator("#j-spx-lista .j-spx-li", { hasText: x }).first();
  await passo("evento del locale: compare nella colonna", async () => {
    await p.click("#spx-add");
    await p.fill("#evt-nom", "Mercato di prova");
    await p.click("#evt-date");
    await giorno(await fra(5));
    await p.click("#evt-add");
    await p.locator("#evt-list .evm-row", { hasText: "Mercato di prova" }).waitFor();
    await p.keyboard.press("Escape");
    await p.locator("#evt-overlay").waitFor({ state: "hidden" });
    await colonna("Mercato di prova").waitFor();
    assert.equal((await eventi()).length, 1);
  });
  await passo("due schermi aperti non si cancellano gli eventi", async () => {
    // Un altro telefono ne aggiunge uno: questa pagina non lo sa.
    const altri = [...(await eventi()), { date: await fra(6), label: "Festa di prova", yearly: false }];
    await db.esegui(`update app_config set value = '${JSON.stringify(altri)}' where key = 'custom_events'`);
    await colonna("Mercato di prova").locator(".j-spx-del").click();
    await colonna("Mercato di prova").locator(".j-spx-del.confirm").click();
    await colonna("Mercato di prova").waitFor({ state: "detached" });
    assert.deepEqual((await eventi()).map((e) => e.label), ["Festa di prova"]);
  });
  await passo("chiusura, dalla riga di un giorno: la data c'e' gia'", async () => {
    await colonna("Festa di prova").click();
    await p.locator("#evt-add-cl").waitFor();
    assert.equal(await p.locator("#evt-overlay .spf-from").getAttribute("data-iso"), await fra(6));
    await p.click("#evt-add-cl");
    await p.waitForTimeout(700);
    const s = await db.sql(`select * from special_days where date_from = '${await fra(6)}'`);
    assert.equal(s.length, 1);
    assert.equal(s[0].type, "closed");
    await p.keyboard.press("Escape");
    await db.esegui("delete from special_days; delete from app_config where key = 'custom_events'");
  });

  await passo("una prenotazione si apre qui, senza cambiare pagina", async () => {
    const oggi = await fra(0);
    await db.esegui(`insert into reservations (date, heure, service_key, people, first_name, last_name, phone, email, status)
      values ('${oggi}', '23:30', 'soir', 2, 'Ada', 'Accueil', '+32470112233', 'ada@prova.test', 'confirmed')`);
    await p.goto(`${B}/admin`);
    await p.locator("#j-resa-lista .j-li", { hasText: "Ada Accueil" }).locator(".j-nome").click();
    await p.locator("#dt-overlay").waitFor();
    assert.match(p.url(), /\/admin\/?$/, "ha cambiato pagina");
    await p.keyboard.press("Escape");
    await p.locator("#dt-overlay").waitFor({ state: "hidden" });
    await db.esegui("delete from reservations where first_name = 'Ada'");
  });
}
