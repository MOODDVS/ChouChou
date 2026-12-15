// Fasce orarie chiuse dentro un service (#105, 13/12/2026).
import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  minutiDi, oraDi, normalizzaFascia, dentroFasce, siSovrappongono, fasceDi, senzaFasce,
} from "../src/lib/fasceChiuse.ts";

test("la fascia e' mezza aperta: 19:00–21:00 chiude 19:00…20:45 e lascia 21:00", () => {
  const f = [{ da: "19:00", a: "21:00" }];
  assert.equal(dentroFasce(minutiDi("18:45"), f), false);
  assert.equal(dentroFasce(minutiDi("19:00"), f), true);
  assert.equal(dentroFasce(minutiDi("20:45"), f), true);
  assert.equal(dentroFasce(minutiDi("21:00"), f), false);
});

test("le ore di Postgres (HH:MM:SS) si leggono come HH:MM", () => {
  assert.equal(minutiDi("19:00:00"), 19 * 60);
  assert.deepEqual(normalizzaFascia("19:00:00", "21:30:00"), { da: "19:00", a: "21:30" });
  assert.equal(oraDi(9 * 60 + 5), "09:05");
});

test("una fascia vuota, rovesciata o con ore sbagliate non e' una fascia", () => {
  assert.equal(normalizzaFascia("21:00", "19:00"), null);
  assert.equal(normalizzaFascia("19:00", "19:00"), null);
  assert.equal(normalizzaFascia("25:00", "26:00"), null);
  assert.equal(normalizzaFascia("", "21:00"), null);
  assert.equal(minutiDi("19:60"), -1);
});

test("fasce attaccate non si sovrappongono, accavallate si'", () => {
  assert.equal(siSovrappongono({ da: "19:00", a: "20:00" }, { da: "20:00", a: "21:00" }), false);
  assert.equal(siSovrappongono({ da: "19:00", a: "20:30" }, { da: "20:00", a: "21:00" }), true);
  assert.equal(siSovrappongono({ da: "19:00", a: "22:00" }, { da: "20:00", a: "21:00" }), true);
});

test("le fasce si filtrano per service e per motivo", () => {
  const fasce = [
    { service_key: "soir", da: "19:00", a: "21:00", reason: "full", pickup: true },
    { service_key: "soir", da: "22:00", a: "22:30", reason: "closed", pickup: false },
    { service_key: "midi", da: "12:00", a: "13:00", reason: "full", pickup: true },
  ];
  assert.equal(fasceDi(fasce, "soir").length, 2);
  assert.equal(fasceDi(fasce, "soir", "closed").length, 1);
  assert.equal(fasceDi(fasce, "brunch").length, 0);
});

test("senzaFasce toglie gli orari di ritiro dentro le fasce", () => {
  const orari = ["18:30", "18:45", "19:00", "19:15", "20:45", "21:00", "21:15"];
  assert.deepEqual(senzaFasce(orari, [{ da: "19:00", a: "21:00" }]), ["18:30", "18:45", "21:00", "21:15"]);
  assert.deepEqual(senzaFasce(orari, []), orari);
});

test("calcolaSlotGiorno toglie le fasce chiuse a pranzo e a cena", async () => {
  const { calcolaSlotGiorno } = await import("../src/lib/slots.ts");
  const { DateTime } = await import("luxon");
  const ora = DateTime.fromISO("2026-12-13T09:00:00", { zone: "Europe/Brussels" });
  const base = {
    lunch_active: false, lunch_open: null, lunch_close: null,
    dinner_active: true, dinner_open: "18:30", dinner_close: "22:00",
    prep_time_minutes: 0, slot_duration_minutes: 15, exceptional_closures: [],
  };
  const senza = calcolaSlotGiorno(ora, base, "Europe/Brussels").dinner;
  const con = calcolaSlotGiorno(ora, { ...base, fasce_chiuse: [{ da: "19:00", a: "21:00" }] }, "Europe/Brussels").dinner;
  assert.ok(senza.includes("19:30"));
  assert.equal(con.includes("19:30"), false);
  assert.equal(con.includes("19:00"), false);
  assert.ok(con.includes("21:00"));
  assert.ok(con.includes("18:45"));
});

test("il modulo resta puro: nessun import (lo usano widget, API e test)", () => {
  const src = readFileSync("src/lib/fasceChiuse.ts", "utf8");
  assert.deepEqual(src.split("\n").filter((r) => /^\s*import\s/.test(r)), []);
});

test("l'API delle prenotazioni rifiuta un orario dentro una fascia chiusa", () => {
  const src = readFileSync("src/pages/api/reservation.ts", "utf8");
  assert.match(src, /if \(dentroFasce\(slotMin, delServizio\)\) return "fasciaChiusa";/);
  assert.match(src, /service_ranges: fasce\.map/);
});

test("gli orari di ritiro passano dalle fasce con la casella «pickup»", () => {
  const src = readFileSync("src/lib/schedule.ts", "utf8");
  assert.match(src, /\.eq\("pickup", true\)/);
  assert.match(src, /fasce_chiuse: fasce/);
});
