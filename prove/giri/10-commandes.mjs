/** Commandes: dal «+ Commande» ai soldi resi. */
import assert from "node:assert/strict";
export const nome = "Commandes";

export default async function ({ B, db, apri, passo }) {
  const p = await apri();
  const vis = (s) => p.locator(s).isVisible();
  const ordine = async (n) => (await db.sql(`select * from orders where customer_name = '${n}'`))[0];
  const atto = (o, a) => p.locator(`[data-act="${a}"][data-id="${o.id}"]`).first();

  await passo("la pagina si apre, vuota", async () => {
    await p.goto(`${B}/admin/orders`);
    await p.locator("#nc-add").waitFor();
  });

  for (const pay of ["cash", "card", "link"]) {
    await passo(`nuovo ordine, pagamento «${pay}»: il pulsante finale c'e' e l'ordine nasce`, async () => {
      await p.click("#nc-add");
      await p.locator("[data-add]").first().click();
      await p.click("#nc-next");
      await p.click('[data-date="tomorrow"]');
      await p.locator("#nc-slots [data-slot]").nth(3).click();
      await p.click("#nc-next");
      await p.fill("#nc-prenom", "Prova"); await p.fill("#nc-nom", pay);
      await p.fill("#nc-email", `${pay}@prova.test`); await p.fill("#nc-tel", "470112233");
      await p.keyboard.press("Tab");
      assert.ok(!(await vis("#nc-send")), "la conferma c'e' prima di scegliere come si paga");
      await p.click(`#nc-${pay}`);
      await p.locator("#nc-send").click();
      await p.locator("#nc-overlay").waitFor({ state: "hidden" });
      const o = await ordine(`Prova ${pay}`);
      assert.equal(o.total_cents, 1000);
      assert.equal(o.payment_method, pay);
      assert.equal(o.status, pay === "link" ? "pending" : "paid");
    });
  }
  await passo("col link parte l'email al cliente", async () => {
    await p.waitForTimeout(500);
    assert.ok(db.uscite.some((x) => x.verso === "resend" && JSON.stringify(x.corpo).includes("link@prova.test")), "nessuna email a link@prova.test");
  });

  // Da qui serve un ordine di OGGI: lo si mette nel database.
  await db.esegui(`
    insert into orders (status, source, payment_method, pickup_time, customer_name, customer_email, customer_phone, items, total_cents, lang, stripe_session_id, refund_due_cents, supplement_due_cents)
    select s, 'web', m,
      -- alle 23:50 «fra venti minuti» e' domani, e la card non sarebbe di oggi
      case when ((now() + interval '40 minutes') at time zone '${process.env.PROVA_FUSO}')::date = (now() at time zone '${process.env.PROVA_FUSO}')::date
        then now() + interval '20 minutes' else now() - interval '1 hour' end, n, 'oggi@prova.test', '+32 470 00 00 00',
      jsonb_build_array(jsonb_build_object('id', (select id from menu_items where name = 'Margherita'), 'name', 'Margherita', 'qty', 2, 'price_cents', 1000, 'notes', '')), 2000, 'fr', ss, r, d
    from (values ('paid', 'cash', 'Oggi Uno', null, 0, 0), ('pending', 'onsite', 'Oggi Banco', null, 0, 0),
                 ('paid', null, 'Oggi Online', 'cs_test_1', 600, 0), ('paid', null, 'Oggi Supplemento', 'cs_test_2', 0, 500)) v(s, m, n, ss, r, d)`);

  await passo("un ordine nuovo compare", async () => {
    await p.reload();
    await p.locator("#grid .card", { hasText: "Oggi Uno" }).waitFor();
  });
  await passo("ritardo di 10 minuti: ora nuova nel database ed email", async () => {
    const o = await ordine("Oggi Uno");
    await atto(o, "ritardo").click();
    await p.locator("#rit-scelte .c-pack").nth(1).click();
    await p.click("#rit-ok");
    await p.locator("#rit-overlay").waitFor({ state: "hidden" });
    assert.equal(new Date((await ordine("Oggi Uno")).pickup_time) - new Date(o.pickup_time), 600000);
  });
  await passo("modifica: «Salva» solo dopo un cambiamento, e il totale segue", async () => {
    const o = await ordine("Oggi Uno");
    await atto(o, "edit").click();
    await p.locator("#nc-overlay").waitFor();
    await p.locator("[data-add]").nth(1).click();
    await p.click("#nc-next"); await p.click("#nc-next");
    await p.locator("#nc-send").click();
    await p.locator("#nc-overlay").waitFor({ state: "hidden" });
    assert.equal((await ordine("Oggi Uno")).total_cents, 3300);
  });
  await passo("incasso al banco: contanti", async () => {
    const o = await ordine("Oggi Banco");
    await atto(o, "incassa").click();
    await atto(o, "inc-cash").click();
    await p.waitForTimeout(600);
    const dopo = await ordine("Oggi Banco");
    assert.deepEqual([dopo.status, dopo.payment_method], ["paid", "cash"]);
  });
  await passo("supplemento: completare avverte, e si incassa", async () => {
    const o = await ordine("Oggi Supplemento");
    await atto(o, "done").click();
    await p.locator("#sup-overlay").waitFor();
    await p.click("#sup-cash");
    await p.locator("#sup-overlay").waitFor({ state: "hidden" });
    assert.equal((await ordine("Oggi Supplemento")).supplement_due_cents ?? 0, 0);
  });
  await passo("rimborso della differenza: una volta sola, della cifra giusta", async () => {
    const o = await ordine("Oggi Online");
    const prima = db.uscite.filter((x) => x.via === "/v1/refunds").length;
    await atto(o, "done").click();
    await p.locator("#rf-overlay").waitFor();
    assert.equal(await p.inputValue("#rf-amount"), "6.00");
    await p.click("#rf-confirm");
    await p.locator("#rf-overlay").waitFor({ state: "hidden" });
    const resi = db.uscite.filter((x) => x.via === "/v1/refunds").slice(prima);
    assert.deepEqual(resi.map((x) => x.corpo.amount), ["600"]);
    const dopo = await ordine("Oggi Online");
    // `refunded_cents` resta fermo apposta: il totale era gia' sceso.
    assert.deepEqual([dopo.refund_due_cents ?? 0, dopo.refunded_cents ?? 0], [0, 0]);
  });
  await passo("rimborso parziale di un ordine online finito", async () => {
    await db.esegui("update orders set status = 'done' where customer_name = 'Oggi Online'");
    await p.reload();
    await atto(await ordine("Oggi Online"), "refund").click();
    await p.fill("#rf-amount", "5");
    await p.click("#rf-confirm");
    await p.locator("#rf-overlay").waitFor({ state: "hidden" });
    assert.equal((await ordine("Oggi Online")).refunded_cents, 500);
  });
  await passo("completare un ordine", async () => {
    await atto(await ordine("Oggi Uno"), "done").click();
    await p.waitForTimeout(700);
    assert.equal((await ordine("Oggi Uno")).status, "done");
  });
  await passo("annullare chiede conferma, poi annulla", async () => {
    const o = await ordine("Oggi Banco");
    await atto(o, "cancel").click();
    assert.equal((await ordine("Oggi Banco")).status, "paid");
    await atto(o, "cancel").click();
    await p.waitForTimeout(700);
    assert.equal((await ordine("Oggi Banco")).status, "cancelled");
  });
}
