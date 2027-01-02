/** La Sala del banco: la piantina, la colonna e il «+», sull'iPad. */
import assert from "node:assert/strict";
export const nome = "Sala del banco";
export default async function ({ B, db, apri, passo }) {
  const p = await apri({ misura: "pc" });
  await p.setViewportSize({ width: 1440, height: 900 });
  const col = p.frameLocator("#sa-resa");

  await passo("si apre con la piantina e la colonna", async () => {
    await p.goto(`${B}/admin/sala`);
    await p.locator("#sa-piu").waitFor();
    await p.waitForTimeout(1500);
  });
  await passo("«+» → Réservation apre il modale sopra la sala, e la colonna si aggiorna", async () => {
    await p.click("#sa-piu"); await p.click('[data-piu="resa"]');
    await p.fill("#m-fname", "Zoe"); await p.fill("#m-tel", "470445566"); await p.keyboard.press("Tab");
    await p.locator(".nm-slot:not([disabled])").last().click();
    await p.click("#m-save");
    await p.locator("#m-overlay").waitFor({ state: "hidden" });
    await col.locator("#rows .res", { hasText: "Zoe" }).waitFor();
    assert.equal((await db.sql("select id from reservations where first_name = 'Zoe'")).length, 1);
  });
  await passo("dalla colonna: dettagli e matita, sopra la sala", async () => {
    await col.locator(".res", { hasText: "Zoe" }).locator(".r-name").click();
    await p.locator("#dt-overlay").waitFor(); await p.keyboard.press("Escape");
    await col.locator(".res", { hasText: "Zoe" }).locator(".b-edit").click();
    await p.locator("#m-overlay").waitFor(); await p.keyboard.press("Escape");
    await p.locator("#m-overlay").waitFor({ state: "hidden" });
  });
  /* ⚠️ 2/1/2027, 450 Gradi: alle 13:03 la tavolata delle 12:30 era «En cours»
     nella colonna e il suo tavolo spento sulla piantina. Subito dopo
     mezzanotte si salta: la prenotazione sarebbe di ieri. */
  await passo("in ritardo: lo dicono la colonna E la piantina, finche' non si siedono", async () => {
    const F = process.env.PROVA_FUSO || "Europe/Brussels";
    const [{ d, h, m }] = await db.sql(`select (now() at time zone '${F}')::date::text d, to_char((now() at time zone '${F}') - interval '33 minutes', 'HH24:MI') h, extract(hour from now() at time zone '${F}')*60 + extract(minute from now() at time zone '${F}') m`);
    if (Number(m) < 40) return;
    const [tav] = await db.sql("select id, name from restaurant_tables where name = 'S3'");
    await db.esegui(`update reservations set status = 'done' where status in ('seated','confirmed') and tables::text like '%${tav.id}%'`);
    await db.esegui(`insert into reservations (date, heure, service_key, people, first_name, last_name, phone, email, status, source, tables)
      values ('${d}', '${h}', 'soir', 2, 'Rita', 'Tardi', '1', 'rita@prova.test', 'confirmed', 'phone', '["${tav.id}"]')`);
    await p.reload();
    const pillola = col.locator(".res", { hasText: "Rita" }).locator(".r-badge");
    await pillola.waitFor();
    assert.match(await pillola.getAttribute("class"), /is-ritardo/);
    assert.match(await pillola.textContent(), /3[345]/);
    const tavolo = p.frameLocator("#sa-mappa").locator(`a.pm-tav[aria-label="S3"]`).first();
    assert.match(await tavolo.getAttribute("class"), /is-libero.*is-bordo/);
    assert.match(await tavolo.locator(".pm-timer.is-ritardo").textContent(), /\+3[345] min/);
    // «En cours» dal menu: la pastiglia cambia e il tavolo diventa verde.
    await pillola.click();
    await col.locator('.st-menu [data-st="seated"]').click();
    await col.locator(".res", { hasText: "Rita" }).locator(".r-badge.bl").waitFor();
    await p.frameLocator("#sa-mappa").locator(`a.pm-tav.is-verde[aria-label="S3"]`).first().waitFor({ state: "attached" });
    // La stessa pastiglia nella pagina Réservations e nella Accueil.
    await db.esegui("update reservations set status = 'confirmed', seated_at = null where first_name = 'Rita'");
    await p.goto(`${B}/admin/reservations`);
    await p.locator(".res", { hasText: "Rita" }).locator(".r-badge.is-ritardo").waitFor();
    await p.goto(`${B}/admin`);
    await p.locator(".j-badge.is-ritardo").first().waitFor();
    await db.esegui("update reservations set status = 'cancelled' where first_name = 'Rita'");
  });
}
