/**
 * IL RISTORANTE DELLE PROVE: due sale, un menu corto, gli orari larghi — le
 * prove devono passare a mezzogiorno come alle tre di notte.
 */
const j = (x) => `'${JSON.stringify(x).replace(/'/g, "''")}'`;

export async function semina(db) {
  db.creaUtente("capo@prova.test", "prova-prova-1", { role: "admin" }, { first_name: "Capo", last_name: "Prova" });
  db.creaUtente("super@prova.test", "prova-prova-1", { role: "super", is_super: true }, { first_name: "Super" });
  db.creaUtente("sala@prova.test", "prova-prova-1", { role: "palmare" });

  await db.esegui(`
    update settings set lunch_active = true, lunch_open = '00:00', lunch_close = '12:00',
      dinner_active = true, dinner_open = '12:00', dinner_close = '23:45', prep_time_minutes = 5, slot_duration_minutes = 15;

    insert into app_config (key, value) values
      ('reservation_services', ${j([{ key: "midi", from: "00:00", to: "12:00" }, { key: "soir", from: "12:00", to: "23:45" }])}),
      ('timezone', '${process.env.PROVA_FUSO}'),
      ('reservation_slot_minutes', '15'),
      ('reservation_hold_minutes', '90'),
      ('reservation_zones', ${j([{ name: "Sala", seats: 20 }, { name: "Terrazza", seats: 10 }])}),
      ('reservation_plan_mode', '1'),
      ('reservation_auto_tables', '1'),
      ('reservation_plan_links', '{}'),
      ('orders_pay_onsite', '1'),
      ('orders_future_days', '7'),
      ('orders_table', '1'),
      ('orders_table_tab', '1'),
      ('orders_table_counter', '1'),
      ('kitchen_email', 'cucina@prova.test'),
      ('reservation_notify_email', 'cucina@prova.test')
    on conflict (key) do update set value = excluded.value;

    insert into coupons (code, code_norm, discount_type, discount_value) values ('PROVA10', 'prova10', 'percent', 10);

    insert into restaurant_tables (zone, name, seats, shape, x, y, w, h) values
      ('Sala', 'S1', 2, 'square', 40, 40, 100, 100), ('Sala', 'S2', 4, 'square', 200, 40, 100, 100),
      ('Sala', 'S3', 4, 'round', 360, 40, 100, 100), ('Sala', 'S4', 6, 'rect', 40, 220, 200, 100),
      ('Terrazza', 'T1', 2, 'square', 40, 40, 100, 100), ('Terrazza', 'T2', 4, 'square', 200, 40, 100, 100);

    insert into menu_items (category, category_order, sort_order, name, price_cents) values
      ('Pizze', 1, 1, 'Margherita', 1000), ('Pizze', 1, 2, 'Calzone', 1300), ('Dolci', 2, 1, 'Tiramisu', 600);
  `);
  // S1 e S2 si uniscono (6 posti): le catene si scrivono con gli id.
  const id = Object.fromEntries((await db.sql("select id, name from restaurant_tables")).map((r) => [r.name, r.id]));
  await db.esegui(`update app_config set value = ${j({ Sala: [[id.S1, id.S2]] })} where key = 'reservation_plan_links'`);
}
