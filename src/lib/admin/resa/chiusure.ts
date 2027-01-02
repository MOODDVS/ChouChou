/**
 * CHIUDERE E RIAPRIRE un servizio, una fascia oraria o una sezione (2/1/2027,
 * roadmap M12). Le chiamate, una volta sola: le usano i due modali e le
 * pillole «chiuso» della pagina Prenotazioni.
 *
 * Ogni funzione LANCIA col messaggio del server, e dopo un cambio avvisa chi
 * mostra le prenotazioni (`azioni.ts`).
 */
import { esc } from "../../esc";
import { authFresh } from "../auth";
import { conAttesa } from "../attesa";
import { avvisa } from "../toast";
import { prenotazioniCambiate } from "./azioni";
import { calendarioPrenotazioni } from "./calendario";
import { dataFr, tr } from "./dati";
import { ICO_TRASH } from "./icone";

type Json = Record<string, unknown>;
const SERVIZI = "/api/admin/service-closures";
const SEZIONI = "/api/admin/zone-closures";

/** Il messaggio da mostrare: quello del server, o «rete» se non ha risposto. */
export const motivo = (e: unknown): string => (e instanceof Error && !(e instanceof TypeError) ? e.message : tr("res.connErr"));
export const dilloMale = (e: unknown): void => avvisa(motivo(e), { errore: true });

export async function leggiChiusure(url: string): Promise<Json> {
  const r = await fetch(url, { headers: await authFresh() });
  if (!r.ok) throw new Error(tr("sup.load.error"));
  return (await r.json()) as Json;
}
async function cambia(url: string, corpo?: Json): Promise<Json> {
  // Senza corpo e' una cancellazione: POST con X-Method-Override, perche' il
  // WAF di Hostinger blocca i DELETE dai telefoni.
  const r = await fetch(url, {
    method: "POST",
    headers: await authFresh(corpo ? {} : { "X-Method-Override": "DELETE" }),
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  });
  const j = (await r.json().catch(() => ({}))) as Json;
  if (!r.ok) throw new Error(String(j.error || tr("common.saveErr")));
  calendarioPrenotazioni().dimentica(); // i giorni chiusi e pieni sono cambiati
  void prenotazioniCambiate();
  return j;
}
const q = encodeURIComponent;

/* ---------- servizi e fasce ---------- */
export const chiudiServizio = (data: string, chiave: string, perche: string) => cambia(SERVIZI, { date: data, service_key: chiave, reason: perche });
export const riapriServizio = (data: string, chiave: string) => cambia(`${SERVIZI}?date=${data}&service_key=${q(chiave)}`);
/** «Fino alla riapertura»: vale per ogni giorno, non per una data. */
export const servizioFermo = (chiave: string, fermo: boolean) => cambia(SERVIZI, { permanent_key: chiave, closed: fermo });
export const chiudiFascia = (data: string, chiave: string, perche: string, range: { from: string; to: string; pickup: boolean }) =>
  cambia(SERVIZI, { date: data, service_key: chiave, reason: perche, range });
export const riapriFascia = (id: string) => cambia(`${SERVIZI}?range_id=${q(id)}`);

/* ---------- sezioni ---------- */
export const chiudiSezione = (data: string, zona: string, perche: string) => cambia(SEZIONI, { date: data, zone: zona, reason: perche });
export const riapriSezione = (data: string, zona: string) => cambia(`${SEZIONI}?date=${data}&zone=${q(zona)}`);
export const sezioneFerma = (zona: string, ferma: boolean) => cambia(SEZIONI, { permanent_zone: zona, closed: ferma });

/* ---------- i pezzi che i due modali hanno uguali ---------- */

/** «Prossime chiusure», in fondo al modale: l'elenco, e il cestino in due
 *  tocchi. `righe` le legge, `riapri` riceve i `data-*` del bottone. */
export function elencoFuturo(
  overlay: HTMLElement,
  box: HTMLElement,
  righe: () => Promise<{ data: string; info: string; dati: Record<string, string> }[]>,
  riapri: (d: DOMStringMap) => Promise<unknown>,
): { carica: () => Promise<void> } {
  let armato: HTMLElement | null = null;
  let timer = 0;
  const disarma = () => {
    window.clearTimeout(timer);
    if (!armato) return;
    armato.classList.remove("confirm");
    armato.innerHTML = ICO_TRASH;
    armato = null;
  };
  async function carica(): Promise<void> {
    disarma();
    try {
      const lista = await righe();
      box.innerHTML = lista.length
        ? lista.map((r) => `<div class="sv-fut-row">
              <span class="sv-fut-date">${dataFr(r.data)}</span>
              <span class="sv-fut-info">${r.info}</span>
              <button type="button" class="sv-fut-x"${Object.entries(r.dati).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("")} title="${tr("home.reopenNote")}">${ICO_TRASH}</button>
            </div>`).join("")
        : `<p class="sv-vuoto">${tr("res.noClosureScheduled")}</p>`;
    } catch { box.innerHTML = ""; }
  }
  overlay.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(".sv-fut-x");
    if (!b) { disarma(); return; }
    // Primo tocco: chiede conferma. Secondo: riapre.
    if (armato !== b) {
      disarma();
      armato = b;
      b.classList.add("confirm");
      b.textContent = tr("common.confirm");
      timer = window.setTimeout(disarma, 4000);
      return;
    }
    disarma();
    void conAttesa(b, async () => {
      try { await riapri(b.dataset); } catch (err) { dilloMale(err); }
      await carica();
    });
  });
  return { carica };
}
