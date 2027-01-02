/**
 * LE PRENOTAZIONI NEL BROWSER (1/1/2027, roadmap M12) — quello che serve a
 * ogni pagina e a ogni modale che ne parla: configurazione, piano della sala,
 * giorni gia' letti, l'ora del ristorante.
 *
 * ⚠️ UNO STATO SOLO PER PAGINA. Prima stava dentro lo script di
 * `reservations.astro`, e per questo i suoi modali non si potevano aprire da
 * nessun'altra parte. Ora chi ha gia' letto un giorno lo consegna
 * (`riceviGiorno`), e chi non ha letto niente (la Sala, il palmare) chiama
 * `preparaPrenotazioni()`: i modali trovano gli stessi dati nei due casi.
 */
import { authFresh } from "../auth";
import { fase as faseDi, holdDi as holdDiLib, holdR as holdRLib, minutiDa, minutiRitardo, statoMostrato, voceStato, type ArriviAMano, type Fase, type StatoMostrato } from "../resaStato";
import { attivoNelGiornoSpeciale } from "../giornataRegole";
import { nomeServizio } from "../../reservationI18n";
import { LANG, LOC, tr } from "../lingua";
import type { ConfigResa, GiornoResa, Resa, RispostaGiorno, ServizioGiorno } from "./tipi";

export type { Resa } from "./tipi";

export { LANG, LOC, tr };

/** Configurazione e piano della sala. Si LEGGONO da qui, mai copiati: la
 *  copia di uno script resterebbe indietro al primo aggiornamento. */
export const resa: {
  pronta: boolean;
  cfg: ConfigResa;
  holdMinutes: number;
  /** Gli arrivi si segnano con un tocco (piano di sala acceso): `resaStato.ts`. */
  arriviAMano: boolean;
  fuso: string;
  piano: {
    letto: number;
    /** Piano di sala acceso (`reservation_plan_mode`). */
    acceso: boolean;
    /** Attribuzione automatica dei tavoli. */
    auto: boolean;
    /** id -> nome e id -> sezione. `null` = piano spento: niente tavoli sulle card. */
    nomi: Map<string, string> | null;
    zone: Map<string, string> | null;
    tavoli: { id: string; zone: string; name: string; seats: number }[];
    /** Sezione -> gruppi di tavoli unibili. */
    legami: Record<string, string[][]>;
    /** Persone «insieme» al massimo per sezione (tavolo o catena). */
    max: Map<string, number> | null;
    /** L'ordine delle sezioni da riempire. */
    priorita: string[];
  };
} = {
  pronta: false,
  cfg: { slot_minutes: 30, services: [], zones: [] },
  holdMinutes: 90,
  arriviAMano: false,
  // Il fuso del RISTORANTE, subito (`data-tz`): la config arriva dopo, e
  // «oggi» si decide prima. Con Bruxelles fisso, a Dubai dopo mezzanotte la
  // pagina si apriva sul giorno prima (1/1/2027).
  fuso: (typeof document === "undefined" ? null : document.querySelector<HTMLElement>("[data-tz]"))?.dataset.tz || "Europe/Brussels",
  piano: { letto: 0, acceso: false, auto: true, nomi: null, zone: null, tavoli: [], legami: {}, max: null, priorita: [] },
};

/* ---------- l'ora del ristorante ---------- */
export function isoOggi(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: resa.fuso }).format(new Date());
}
export function isoPiuGiorni(iso: string, g: number): string {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + g);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** AAAA-MM-GG -> GG/MM/AAAA. */
export function dataFr(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
export function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
export function minutiOra(): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: resa.fuso, hour: "2-digit", minute: "2-digit", hour12: false })
    .format(new Date())
    .split(":");
  return Number(h) * 60 + Number(m);
}

/* ---------- durate e stati: la regola sta in `resaStato.ts` ---------- */
/** Durée d'occupation di un servizio (ripiego: quella generale). */
export function holdDi(serviceKey: string | null): number {
  return holdDiLib(serviceKey, resa.cfg.services, resa.holdMinutes);
}
/** Finestra reale del tavolo per QUESTA prenotazione: servizio + estensione. */
export function holdR(x: { service_key: string | null; extra_minutes?: number | null }): number {
  return holdRLib(x, resa.cfg.services, resa.holdMinutes);
}
/** Fase temporale: future | encours | passe, all'ora della SALA. */
export function fase(r: Resa): Fase {
  return faseDi(r, { oggi: isoOggi(), minuti: minutiOra() }, resa.cfg.services, resa.holdMinutes);
}
const arrivi = (r: Resa): ArriviAMano | null => (resa.arriviAMano ? { ritardo: ritardoDi(r) } : null);
/** I minuti passati dall'ora della prenotazione, all'orologio della SALA. */
export function ritardoDi(r: Resa): number {
  return minutiRitardo(r, { oggi: isoOggi(), minuti: minutiOra() });
}
/** Quello che dice la pastiglia. */
export function statoPastiglia(r: Resa): StatoMostrato | null {
  return statoMostrato(r.status, fase(r), arrivi(r));
}
/** La voce del menu: confermata a orario passato -> Finito, all'ora -> In
 *  corso; col piano di sala resta Confermata finche' non si siedono. */
export function statoVisuale(r: Resa): string {
  return voceStato(r.status, fase(r), arrivi(r));
}
export const STATI_MENU: { st: string; label: string; colore: string }[] = [
  { st: "pending", label: tr("res.stPending"), colore: "var(--c-accent)" },
  { st: "confirmed", label: tr("res.stConfirmed"), colore: "#2e9e6b" },
  { st: "seated", label: tr("res.stSeated"), colore: "#3b82f6" },
  { st: "done", label: tr("res.stDone"), colore: "var(--c-muted)" },
  { st: "noshow", label: tr("res.stNoshow"), colore: "var(--c-accent)" },
  { st: "cancelled", label: tr("res.stCancelled"), colore: "#ed1c24" },
];
export const RAGIONE_FR: Record<string, string> = { full: tr("res.full"), closed: tr("res.closedExcept"), permanent: tr("res.untilReopen") };

/* ---------- i servizi ---------- */
/** I servizi configurati, in minuti e NELL'ORDINE DELLA GIORNATA: il pranzo a
 *  sinistra e scelto per primo (Enzo, 31/12/2026). */
export function serviziInMinuti(): ServizioGiorno[] {
  const passo = resa.cfg.slot_minutes || 30;
  const daCfg = (resa.cfg.services ?? [])
    .map((sv) => {
      const n = Math.floor(Number(sv.slot));
      return {
        key: sv.key,
        label: nomeServizio(sv.key, LANG),
        da: minutiDa(sv.from),
        a: minutiDa(sv.to),
        hold: holdDi(sv.key),
        slot: Number.isFinite(n) && n >= 10 && n <= 120 ? n : passo,
        days: Array.isArray(sv.days) ? sv.days : [],
      };
    })
    .filter((sv) => sv.da >= 0 && sv.a > sv.da)
    .sort((x, y) => x.da - y.da);
  return daCfg.length
    ? daCfg
    : [
        { key: "midi", label: "Midi", da: 12 * 60, a: 14 * 60, hold: resa.holdMinutes, slot: passo, days: [] },
        { key: "soir", label: "Soir", da: 18 * 60, a: 21 * 60 + 30, hold: resa.holdMinutes, slot: passo, days: [] },
      ];
}
/** Il servizio e' attivo quel giorno della settimana? (days vuoto = tutti). */
export function serveGiorno(sv: { days: number[] }, iso: string): boolean {
  if (!sv.days || sv.days.length === 0) return true;
  return sv.days.includes(new Date(iso + "T12:00:00").getDay());
}
/** Servizio attivo in un jour spécial «ouvert». ⚠️ La regola — i token
 *  «chiave|dalle-alle» — sta in `giornataRegole.ts`. */
export function attivoSpeciale(sv: { key: string; da: number; a: number }, lista: string[] | null): boolean {
  return attivoNelGiornoSpeciale(sv.key, hhmm(sv.da), hhmm(sv.a), lista);
}

/* ---------- i tavoli di una prenotazione ---------- */
export function etichettaTavoli(r: Resa): string {
  const mappa = resa.piano.nomi;
  if (!Array.isArray(r.tables) || r.tables.length === 0 || !mappa) return "";
  const nomi = r.tables.map((id) => mappa.get(String(id)) ?? "").filter(Boolean);
  if (nomi.length > 3) return nomi.slice(0, 3).join("+") + " …";
  return nomi.join("+");
}
/** La sezione scelta, o quella del primo tavolo (prenotazioni «Indifférent»). */
export function sezioneTavoli(r: Resa): string {
  if (r.zone) return r.zone;
  if (!Array.isArray(r.tables) || !r.tables.length) return "";
  return resa.piano.zone?.get(String(r.tables[0])) ?? "";
}

/* ---------- i giorni letti ---------- */
const FRESCO_MS = 30_000;
const giorni = new Map<string, GiornoResa>();
const inCorso = new Map<string, { giro: Promise<boolean>; poi: Set<() => void> }>();

/** Consegna un giorno gia' letto (dalla pagina, o dai dati del server). */
export function riceviGiorno(iso: string, j: RispostaGiorno): void {
  if (j.hold_minutes) resa.holdMinutes = j.hold_minutes;
  if (typeof j.arrivi_a_mano === "boolean") resa.arriviAMano = j.arrivi_a_mano;
  if (j.config) {
    resa.cfg = j.config;
    if (j.config.timezone) resa.fuso = j.config.timezone;
    resa.pronta = true;
  }
  giorni.set(iso, {
    letto: Date.now(),
    rese: j.reservations ?? [],
    chiusure: j.closures ?? [],
    chiusureZone: j.zone_closures ?? [],
    speciale: Boolean(j.special_open),
    serviziSpeciali: j.special_services ?? null,
  });
}
/** Legge un giorno dal server. Due richieste insieme per lo stesso giorno: una. */
export function caricaGiorno(iso: string, poi?: () => void): Promise<boolean> {
  const gia = inCorso.get(iso);
  if (gia) { if (poi) gia.poi.add(poi); return gia.giro; }
  const dopo = new Set<() => void>(poi ? [poi] : []);
  const giro = (async () => {
    try {
      const res = await fetch("/api/admin/reservations?date=" + iso, { headers: await authFresh() });
      if (!res.ok) return false;
      riceviGiorno(iso, (await res.json()) as RispostaGiorno);
      return true;
    } catch { return false; /* senza dati: niente sbarrato, si riprova */ }
    finally { inCorso.delete(iso); }
  })();
  inCorso.set(iso, { giro, poi: dopo });
  void giro.then((ok) => { if (ok) dopo.forEach((f) => f()); });
  return giro;
}
/** Il giorno in memoria, subito. Se manca o e' vecchio di mezzo minuto si
 *  rilegge, e `pronto` dice quando (sempre la stessa funzione, non una nuova
 *  a ogni chiamata: cosi' parte una volta sola). */
export function giornoResa(iso: string, pronto?: () => void): GiornoResa | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const g = giorni.get(iso);
  if (!g || Date.now() - g.letto > FRESCO_MS) void caricaGiorno(iso, pronto);
  return g ?? null;
}
export function dimenticaGiorni(): void { giorni.clear(); }

/* ---------- il piano della sala ---------- */
export async function caricaPiano(): Promise<void> {
  const p = resa.piano;
  try {
    const r = await fetch("/api/admin/tables", { headers: await authFresh() });
    if (!r.ok) return;
    const j = await r.json();
    const tavoli = ((j.tables ?? []) as { id: string; name: string; zone: string; seats: number }[]).map((t) => ({
      id: String(t.id), zone: String(t.zone ?? "").trim(), name: String(t.name ?? ""), seats: Math.floor(Number(t.seats)) || 0,
    }));
    p.letto = Date.now();
    p.tavoli = tavoli;
    p.auto = j.auto_tables !== false;
    p.acceso = Boolean(j.plan_mode);
    p.priorita = Array.isArray(j.priority) ? (j.priority as unknown[]).map(String) : [];
    if (!p.acceso) {
      // Piano spento: nessun nome tavolo -> le card non mostrano tavoli. La
      // sezione scelta resta visibile.
      p.max = null; p.nomi = null; p.zone = null;
      return;
    }
    p.nomi = new Map(tavoli.map((t) => [t.id, t.name]));
    p.zone = new Map(tavoli.map((t) => [t.id, t.zone]));
    p.legami = (j.links ?? {}) as Record<string, string[][]>;
    // Persone «insieme» per sezione: il tavolo piu' grande o la catena piu' capiente.
    const posti = new Map(tavoli.map((t) => [t.id, t.seats]));
    const m = new Map<string, number>();
    for (const t of tavoli) if (t.zone) m.set(t.zone, Math.max(m.get(t.zone) ?? 0, t.seats));
    for (const [z, gruppi] of Object.entries(p.legami)) {
      if (!Array.isArray(gruppi)) continue;
      for (const g of gruppi) {
        if (!Array.isArray(g)) continue;
        m.set(z, Math.max(m.get(z) ?? 0, g.reduce((t, id) => t + (posti.get(String(id)) ?? 0), 0)));
      }
    }
    p.max = p.auto ? m : null; // manuale: niente avvisi sulle combinazioni
  } catch { p.max = null; }
}

/* ---------- pronti ad aprire un modale ---------- */
const PIANO_VECCHIO_MS = 5 * 60_000;
let preparazione: Promise<void> | null = null;
/**
 * Legge quello che serve ai modali, se non c'e' gia'. Una pagina che li apre
 * la chiama appena puo' (`void preparaPrenotazioni()`): cosi' al tocco sono
 * pronti e si aprono subito.
 */
export async function preparaPrenotazioni(): Promise<void> {
  if (resa.pronta && resa.piano.letto) {
    if (Date.now() - resa.piano.letto > PIANO_VECCHIO_MS) void caricaPiano();
    return;
  }
  preparazione ??= Promise.all([
    resa.pronta ? null : caricaGiorno(isoOggi()),
    resa.piano.letto ? null : caricaPiano(),
  ]).then(() => undefined).finally(() => { preparazione = null; });
  await preparazione;
}
