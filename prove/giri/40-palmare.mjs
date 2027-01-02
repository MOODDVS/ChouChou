/** Il telefono del cameriere: sedere, ordinare, incassare. */
import assert from "node:assert/strict";
export const nome = "Palmare";
export default async function ({ B, db, apri, passo }) {
  const p = await apri({ misura: "telefono", chi: "sala@prova.test" });
  const S1 = (await db.sql("select id from restaurant_tables where name = 'S1'"))[0].id;
  const seduta = async () => (await db.sql(`select * from reservations where status = 'seated' and tables @> '["${S1}"]'`))[0];

  await passo("la sala si apre, coi tavoli", async () => {
    await p.goto(`${B}/admin/salle`);
    await p.locator("text=S1").first().waitFor();
  });
  await passo("il resto dell'admin gli e' chiuso", async () => {
    await p.goto(`${B}/admin/clients`);
    assert.match(new URL(p.url()).pathname, /^\/admin\/salle/);
  });
  await passo("walk-in su un tavolo libero", async () => {
    await p.goto(`${B}/admin/salle/table?id=${S1}`);
    await p.click("#tb-walkin");
    await p.click('.tb-n[data-n="2"] >> visible=true');
    await p.click("#tb-installa");
    await p.waitForTimeout(1200);
    assert.ok(await seduta(), "nessuno e' seduto a S1");
  });
  await passo("un ordine dal tavolo", async () => {
    await p.goto(`${B}/admin/salle/order?id=${S1}`);
    await p.locator(".od-piatto", { hasText: "Margherita" }).first().click();
    await p.click("#od-recap-btn");
    await p.click("#od-invia");
    await p.waitForTimeout(1200);
    const o = (await db.sql(`select * from orders where reservation_id = '${(await seduta()).id}'`))[0];
    assert.equal(o?.total_cents, 1000);
  });
  await passo("si incassa in contanti", async () => {
    await p.goto(`${B}/admin/salle/table?id=${S1}`);
    await p.click("#tb-totale");
    await p.click("#tb-incassa");
    await p.click('[data-metodo="cash"]');
    await p.waitForTimeout(1200);
    const o = (await db.sql("select * from orders where reservation_id is not null"))[0];
    assert.ok(["paid", "done"].includes(o.status), `l'ordine e' «${o.status}»`);
    assert.equal(o.payment_method, "cash");
    assert.equal(await seduta(), undefined, "pagato tutto, ma il tavolo resta occupato");
  });
  await passo("la prossima del tavolo sta una volta sola, e si siede con un tocco", async () => {
    const S4 = (await db.sql("select id from restaurant_tables where name = 'S4'"))[0].id;
    const oggi = (await db.sql(`select (now() at time zone '${process.env.PROVA_FUSO}')::date::text d`))[0].d;
    await db.esegui(`insert into reservations (date, heure, service_key, people, first_name, last_name, phone, email, status, tables) values
      ('${oggi}', '23:55', 'soir', 5, 'Nora', 'Prossima', '1', 'n@prova.test', 'confirmed', '["${S4}"]'),
      ('${oggi}', '23:55', 'soir', 2, 'Otto', 'Altro', '2', 'o@prova.test', 'confirmed', null)`);
    await p.goto(`${B}/admin/salle/table?id=${S4}`);
    await p.locator("#tb-prossima", { hasText: "Nora Prossima" }).waitFor();
    assert.equal(await p.locator("#tb-rese", { hasText: "Nora" }).count(), 0, "ripetuta nella lista");
    assert.equal(await p.locator("#tb-rese .tb-lista-riga", { hasText: "Otto" }).count(), 1);
    await p.click("#tb-prossima [data-resa]");
    await p.click("#tb-installa-resa");
    await p.waitForTimeout(1200);
    assert.equal((await db.sql("select status from reservations where first_name = 'Nora'"))[0].status, "seated");
    await db.esegui("delete from reservations where first_name in ('Nora', 'Otto')");
  });
}
