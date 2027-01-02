/** Il QR sul tavolo: il cliente ordina dal posto, e paga. */
import assert from "node:assert/strict";
export const nome = "Tavolo col QR";
export default async function ({ B, db, apri, passo }) {
  const p = await apri({ misura: "telefono", chi: null });
  const T = Object.fromEntries((await db.sql("select id, name from restaurant_tables")).map((t) => [t.name, t.id]));
  const ordine = async (n) => (await db.sql(`select * from orders where customer_name like '${n}%' order by created_at desc`))[0];
  async function compila(tavolo, piatto, chi) {
    await p.goto(`${B}/table?table=${T[tavolo]}`);
    await p.locator(".tbl-tav-n", { hasText: tavolo }).waitFor();
    await p.locator(".order-item", { hasText: piatto }).locator(".order-item-add").click();
    await p.locator("button.order-mobcart").click();
    await p.locator(".tbl-p", { hasText: /^2$/ }).click();
    await p.locator('.order-form input[type="text"]').first().fill(chi);
    await p.locator('.order-form input[type="email"]').fill(`${chi.toLowerCase()}@prova.test`);
    await p.locator(".order-consent input").check();
  }
  const bottone = (testo) => p.locator(".order-cart--checkout button", { hasText: testo });

  await passo("il QR apre il menu di quel tavolo, e si paga al banco", async () => {
    await compila("T1", "Calzone", "Elio");
    await bottone(/comptoir/i).click();
    await p.waitForURL(/\/table\?/);
    await p.waitForTimeout(600);
    const o = await ordine("Elio");
    assert.deepEqual([o.status, o.payment_method, o.total_cents], ["pending", "onsite", 1300]);
  });
  await passo("il tavolo risulta occupato, e l'ordine e' attaccato a quel tavolo", async () => {
    const o = await ordine("Elio");
    const r = (await db.sql(`select * from reservations where id = '${o.reservation_id}'`))[0];
    assert.equal(r.status, "seated");
    assert.ok(r.tables.includes(T.T1), "seduto a un altro tavolo");
  });
  await passo("pagare online dal tavolo porta da Stripe, con la cifra giusta", async () => {
    await compila("T2", "Margherita", "Fede");
    await bottone(/payer et commander/i).click();
    await p.waitForURL("**/paga");
    assert.equal((await ordine("Fede")).total_cents, 1000);
    const righe = db.uscite.filter((x) => x.via === "/v1/checkout/sessions").at(-1).corpo;
    assert.equal(righe["line_items[0][price_data][unit_amount]"], "1000");
  });
  await passo("il cameriere lo vede sul palmare", async () => {
    const c = await apri({ misura: "telefono", chi: "sala@prova.test" });
    await c.goto(`${B}/admin/salle/table?id=${T.T1}`);
    await c.locator("text=Calzone").first().waitFor();
  });
}
