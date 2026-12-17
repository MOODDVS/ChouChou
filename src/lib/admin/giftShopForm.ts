/**
 * LA VENDITA DEI BUONI SUL SITO — la logica del modulo (17/12/2026).
 *
 * Il modulo e' `components/admin/GiftShopForm.astro`, nello stesso modo in
 * due posti: il modale «Vente en ligne» di Marketing e il tab «Marketing»
 * di Réglages. Una chiave sola, `gift_shop` (`/api/admin/gift-shop`); il
 * server la ripulisce (`buoniVendita.ts`): qui si sceglie e basta.
 */
import { esc } from "../esc";

export interface ConfigVendita {
  on: boolean; amounts: number[]; free: boolean; min: number; max: number;
  months: number; ship: boolean; ship_cents: number; conditions: string;
}

export interface ModuloVendita {
  /** Legge la configurazione e riempie il modulo. null = non si e' potuta leggere. */
  carica(): Promise<ConfigVendita | null>;
  /** Salva quello che c'e' nel modulo. Rende la configurazione salvata, o null (l'errore e' gia' scritto). */
  salva(): Promise<ConfigVendita | null>;
}

const BASE = [2500, 5000, 7500, 10000, 15000, 20000];
const euro = (c: number) => (c % 100 ? (c / 100).toFixed(2).replace(".", ",") : String(c / 100)) + " €";
const cent = (v: string) => { const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };

export function avviaModuloVendita(o: {
  tr: (k: string) => string;
  intestazioni: () => Record<string, string>;
  /** Dopo ogni lettura o salvataggio: la vendita e' accesa? (il pallino verde). */
  stato?: (accesa: boolean) => void;
}): ModuloVendita {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const importi = $<HTMLDivElement>("gcv-importi");
  const aggBox = $<HTMLDivElement>("gcv-agg-box");
  const agg = $<HTMLInputElement>("gcv-agg");
  const on = $<HTMLInputElement>("gcv-on");
  const free = $<HTMLInputElement>("gcv-free");
  const min = $<HTMLInputElement>("gcv-min");
  const max = $<HTMLInputElement>("gcv-max");
  const ship = $<HTMLInputElement>("gcv-ship");
  const fee = $<HTMLInputElement>("gcv-ship-fee");
  const mesi = $<HTMLDivElement>("gcv-mesi");
  const err = $<HTMLElement>("gcv-err");
  const qr = $<HTMLDivElement>("gcv-qr");
  const cond = $<HTMLTextAreaElement>("gcv-cond");
  let scelti = new Set<number>();
  let extra: number[] = [];

  const disegnaImporti = () => {
    const tutti = [...new Set([...BASE, ...extra, ...scelti])].sort((a, b) => a - b);
    importi.innerHTML = tutti.map((c) => {
      const x = !BASE.includes(c);
      return `<span class="pick${scelti.has(c) ? " is-on" : ""}" data-c="${c}"${x ? " data-x" : ""}>${euro(c)}${x ? `<span class="gcv-x" data-togli="${c}" aria-hidden="true">×</span>` : ""}</span>`;
    }).join("") + `<span class="pick gcv-piu" data-piu>+ ${esc(o.tr("mk.gsAddAmount"))}</span>`;
  };
  const scatole = () => {
    $<HTMLElement>("gcv-free-box").hidden = !free.checked;
    $<HTMLElement>("gcv-ship-box").hidden = !ship.checked;
  };
  const riempi = (c: ConfigVendita) => {
    on.checked = c.on;
    scelti = new Set(c.amounts);
    extra = c.amounts.filter((x) => !BASE.includes(x));
    disegnaImporti();
    free.checked = c.free;
    min.value = c.min ? String(c.min / 100) : "";
    max.value = c.max ? String(c.max / 100) : "";
    mesi.querySelectorAll<HTMLElement>(".pick").forEach((p) => p.classList.toggle("is-on", Number(p.dataset.m) === c.months));
    ship.checked = c.ship;
    fee.value = (c.ship_cents / 100).toFixed(2);
    cond.value = c.conditions ?? "";
    err.textContent = "";
    qr.hidden = true;
    aggBox.hidden = true;
    scatole();
  };

  free.addEventListener("change", scatole);
  ship.addEventListener("change", scatole);
  mesi.addEventListener("click", (e) => {
    const p = (e.target as HTMLElement).closest<HTMLElement>(".pick");
    if (p) mesi.querySelectorAll(".pick").forEach((x) => x.classList.toggle("is-on", x === p));
  });
  importi.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    const togli = el.closest<HTMLElement>("[data-togli]");
    if (togli) {
      const c = Number(togli.dataset.togli);
      extra = extra.filter((x) => x !== c);
      scelti.delete(c);
      disegnaImporti();
      return;
    }
    if (el.closest("[data-piu]")) { aggBox.hidden = false; agg.focus(); return; }
    const p = el.closest<HTMLElement>("[data-c]");
    if (!p) return;
    const c = Number(p.dataset.c);
    if (scelti.has(c)) scelti.delete(c); else scelti.add(c);
    p.classList.toggle("is-on", scelti.has(c));
  });
  const aggiungi = () => {
    const c = cent(agg.value);
    if (!c) return;
    if (!BASE.includes(c) && !extra.includes(c)) extra.push(c);
    scelti.add(c);
    agg.value = "";
    aggBox.hidden = true;
    disegnaImporti();
  };
  $<HTMLButtonElement>("gcv-agg-ok").addEventListener("click", aggiungi);
  agg.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); aggiungi(); } });
  $<HTMLButtonElement>("gcv-qr-btn").addEventListener("click", (e) => {
    qr.hidden = !qr.hidden;
    (e.currentTarget as HTMLElement).setAttribute("aria-expanded", String(!qr.hidden));
  });
  const copia = $<HTMLButtonElement>("gcv-copia");
  copia.addEventListener("click", async () => {
    const testo = copia.textContent ?? "";
    try {
      await navigator.clipboard.writeText($<HTMLInputElement>("gcv-link").value);
      copia.textContent = "✓";
      setTimeout(() => { copia.textContent = testo; }, 1500);
    } catch { $<HTMLInputElement>("gcv-link").select(); }
  });

  return {
    async carica() {
      try {
        const r = await fetch("/api/admin/gift-shop", { headers: o.intestazioni() });
        if (!r.ok) return null;
        const j = (await r.json()) as { config: ConfigVendita; stripe: boolean };
        $<HTMLElement>("gcv-nostripe").hidden = j.stripe;
        riempi(j.config);
        o.stato?.(j.config.on);
        return j.config;
      } catch { return null; }
    },
    async salva() {
      err.textContent = "";
      const mese = mesi.querySelector<HTMLElement>(".pick.is-on");
      const config: ConfigVendita = {
        on: on.checked,
        amounts: [...scelti].sort((a, b) => a - b),
        free: free.checked,
        min: cent(min.value),
        max: cent(max.value),
        months: Number(mese?.dataset.m ?? 12),
        ship: ship.checked,
        ship_cents: Math.round((parseFloat(fee.value.replace(",", ".")) || 0) * 100),
        conditions: cond.value,
      };
      if (config.on && !config.amounts.length && !config.free) { err.textContent = o.tr("mk.gsNeedAmount"); return null; }
      try {
        const r = await fetch("/api/admin/gift-shop", { method: "PUT", headers: { ...o.intestazioni(), "Content-Type": "application/json" }, body: JSON.stringify({ config }) });
        const j = (await r.json().catch(() => ({}))) as { config?: ConfigVendita; error?: string };
        if (!r.ok || !j.config) { err.textContent = j.error ?? o.tr("common.saveErr"); return null; }
        o.stato?.(j.config.on);
        return j.config;
      } catch { err.textContent = o.tr("res.connErr"); return null; }
    },
  };
}
