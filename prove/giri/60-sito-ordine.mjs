/** Il cliente ordina dal sito: dal «+» ai soldi, fino alla cucina. */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
export const nome = "Sito: ordinare";

export default async function ({ B, db, apri, passo }) {
  const p = await apri({ misura: "telefono", chi: null });
  /* React si lamenta (#418) quando si torna con un carrello salvato: l'HTML del
     server non lo conosce. Ridisegna da solo e non si vede: si tollera. */
  p.tollera = /React error #418/;
  const ordine = async (n) => (await db.sql(`select * from orders where customer_name like '${n}%' order by created_at desc`))[0];
  const scrive = (chi) => db.uscite.some((x) => x.verso === "resend" && JSON.stringify(x.corpo).includes(chi));
  /** Stripe avvisa il motore: firmato come lo firma lui. */
  async function webhook(orderId, sessione) {
    const corpo = JSON.stringify({ id: `evt_${Date.now()}`, object: "event", type: "checkout.session.completed", data: { object: { id: sessione, object: "checkout.session", payment_status: "paid", metadata: { order_id: orderId } } } });
    const ora = Math.floor(Date.now() / 1000);
    const firma = createHmac("sha256", "whsec_prova").update(`${ora}.${corpo}`).digest("hex");
    return fetch(`${B}/api/stripe-webhook`, { method: "POST", headers: { "stripe-signature": `t=${ora},v1=${firma}` }, body: corpo });
  }
  /** Riempie il modulo fino al bottone finale. */
  async function compila(chi, { domani = true, coupon = "" } = {}) {
    await p.goto(`${B}/order`);
    await p.locator(".order-item", { hasText: "Margherita" }).locator(".order-item-add").click();
    await p.locator(".order-mobcart button >> visible=true").or(p.locator(".order-cart-checkout >> visible=true")).first().click();
    await p.locator(".slotpicker-giorno, .slotpicker-btn").first().waitFor();
    if (domani && (await p.locator(".slotpicker-giorno").count()) > 1) await p.locator(".slotpicker-giorno").nth(1).click();
    await p.locator(".slotpicker-btn").nth(3).click();
    const f = p.locator(".order-form:not(.order-indirizzo)");
    await f.locator('input[type="text"]').nth(0).fill(chi);
    await f.locator('input[type="text"]').nth(1).fill("Sito");
    await f.locator('input[type="tel"]').fill("470112233");
    await f.locator('input[type="email"]').fill(`${chi.toLowerCase()}@prova.test`);
    if (coupon) {
      const casella = p.locator(".order-coupon-ask input");
      if (await casella.count()) await casella.check();
      await p.fill("#order-coupon-field", coupon);
      await p.click(".order-coupon-apply");
      await p.locator(".order-coupon-applied").waitFor();
    }
  }
  const invia = () => p.locator("button.order-cart-checkout").last();

  await passo("senza le condizioni accettate non si paga", async () => {
    await compila("Ada");
    assert.ok(await invia().isDisabled());
  });
  await passo("paga online: l'ordine nasce in attesa e si va da Stripe", async () => {
    await p.locator(".order-pay-opt", { has: p.locator('input[value="online"]') }).first().click().catch(() => {});
    await p.locator(".order-consent input").check();
    await invia().click();
    await p.waitForURL("**/paga");
    const o = await ordine("Ada");
    assert.deepEqual([o.status, o.total_cents], ["pending", 1000]);
    assert.ok(!scrive("ada@prova.test"), "l'email di conferma e' partita prima dei soldi");
  });
  await passo("Stripe conferma: pagato, email al cliente e alla cucina, una volta sola", async () => {
    const o = await ordine("Ada");
    const r = await webhook(o.id, "cs_prova_ada");
    assert.equal(r.status, 200);
    await p.waitForTimeout(600);
    assert.equal((await ordine("Ada")).status, "paid");
    assert.ok(scrive("ada@prova.test"), "nessuna email al cliente");
    assert.ok(scrive("cucina@prova.test"), "nessuna email alla cucina");
    const quante = db.uscite.length;
    await webhook(o.id, "cs_prova_ada");
    await p.waitForTimeout(400);
    assert.equal(db.uscite.length, quante, "lo stesso pagamento ha mandato due volte le email");
  });
  await passo("un pagamento con la firma falsa non vale niente", async () => {
    const r = await fetch(`${B}/api/stripe-webhook`, { method: "POST", headers: { "stripe-signature": "t=1,v1=00" }, body: "{}" });
    assert.equal(r.status, 400);
  });
  await passo("codice promo: lo sconto arriva fino a Stripe", async () => {
    await compila("Bea", { coupon: "PROVA10" });
    await p.locator(".order-pay-opt", { has: p.locator('input[value="online"]') }).first().click().catch(() => {});
    await p.locator(".order-consent input").check();
    await invia().click();
    await p.waitForURL("**/paga");
    const o = await ordine("Bea");
    const pieno = o.items.reduce((s, i) => s + i.qty * i.price_cents, 0);
    assert.equal(o.total_cents, Math.round(pieno * 0.9));
    const sconto = db.uscite.filter((x) => x.via === "/v1/coupons").at(-1)?.corpo.amount_off;
    assert.equal(Number(sconto), pieno - o.total_cents, "Stripe incasserebbe un'altra cifra");
  });
  await passo("paga al ritiro: l'ordine arriva subito, da incassare", async () => {
    await compila("Cleo");
    await p.locator(".order-pay-opt").nth(1).click();
    await p.locator(".order-consent input").check();
    await invia().click();
    await p.waitForURL("**/order-confirm**");
    const o = await ordine("Cleo");
    assert.deepEqual([o.status, o.payment_method], ["pending", "onsite"]);
  });
  await passo("il cliente annulla dal link dell'email", async () => {
    const o = await ordine("Cleo");
    await p.goto(`${B}/order/cancel?token=${o.cancel_token}`);
    await p.click("#oc-btn");
    await p.locator("#oc-done").waitFor();
    assert.equal((await ordine("Cleo")).status, "cancelled");
  });
  await passo("il prezzo lo decide il server, non il browser", async () => {
    const id = (await db.sql("select id from menu_items where name = 'Margherita'"))[0].id;
    await db.esegui("update menu_items set available = false where name = 'Calzone'");
    const no = (await db.sql("select id from menu_items where name = 'Calzone'"))[0].id;
    const r = await fetch(`${B}/api/checkout`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [{ id, qty: 1, price_cents: 1 }, { id: no, qty: 1 }], slot: "13:00", date: new Date(Date.now() + 864e5).toLocaleDateString("en-CA", { timeZone: process.env.PROVA_FUSO }), pay: "online", customer: { name: "X", surname: "Y", phone: "1", email: "x@prova.test" }, lang: "fr" }) });
    await db.esegui("update menu_items set available = true where name = 'Calzone'");
    assert.ok(r.status >= 400, `un piatto spento e' stato venduto (${r.status})`);
  });
  await passo("ordini online spenti: la pagina non esiste e il checkout rifiuta", async () => {
    await db.esegui("insert into app_config (key, value) values ('orders_online', '0') on conflict (key) do update set value = '0'");
    await p.waitForTimeout(100);
    const capo = db.sessione("capo@prova.test").access_token; // un salvataggio dall'admin svuota la cache
    await fetch(`${B}/api/admin/settings`, { method: "PUT", headers: { Authorization: `Bearer ${capo}`, "Content-Type": "application/json" }, body: "{}" });
    let stato = 0;
    for (let i = 0; i < 70 && stato !== 404; i++) { stato = (await fetch(`${B}/order`)).status; if (stato !== 404) await p.waitForTimeout(1000); }
    await db.esegui("update app_config set value = '1' where key = 'orders_online'");
    assert.equal(stato, 404);
  });
}
