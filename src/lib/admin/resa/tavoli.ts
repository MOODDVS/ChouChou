/**
 * IL MODALE «CHANGER DE TABLE» (2/1/2027, roadmap M12).
 *
 *     const r = await scegliTavolo({ … });   // null = ci ha ripensato
 *
 * Si apre sopra il modale della prenotazione. Prima i tavoli perfetti (se non
 * ce ne sono di liberi, subito quelli a 1 posto); un bottone mostra gli altri
 * (`tavoliRegole.ts`). Un tocco su
 * un tavolo lo assegna e chiude. Il guscio e'
 * `components/admin/modali/ModaleTavoli.astro`.
 */
import { esc } from "../../esc";
import { ICONA_OROLOGIO, ICONA_PERSONE, ICONA_TAVOLO } from "../../iconeSala";
import { collegaChiusura, mostraModale } from "../modale";
import { hhmm, resa, tr } from "./dati";
import { gradini, gradiniAperti, opzioniTavoli, statoTavoli, stessiTavoli, type Gradino, type Impegno, type Opzione, type Tavolo } from "./tavoliRegole";

export interface DomandaTavolo {
  persone: number;
  /** In minuti dalla mezzanotte, nell'ora del ristorante. */
  arrivo: number;
  durata: number;
  /** La sezione scelta nella prenotazione: il filtro parte da li'. */
  zona: string;
  /** Il tavolo di adesso, scelto o proposto. */
  attuali: string[];
  impegni: Map<string, Impegno[]>;
}
/** I tavoli scelti (vuoto = senza tavolo), o «fai tu». */
export type RispostaTavolo = { ids: string[] } | "auto";

/** I tavoli delle sezioni che esistono: una sezione rinominata lascia i suoi
 *  tavoli agganciati al nome vecchio. */
export function tavoliDellaSala(): Tavolo[] {
  const zone = new Set(resa.cfg.zones ?? []);
  return resa.piano.tavoli.filter((t) => !zone.size || zone.has(t.zone));
}
export const scriviPosti = (n: number): string => tr(n === 1 ? "res.tab.seat" : "res.tab.seats").replace("{n}", String(n));
/** «+1», «−2»: arancione se mancano posti. Niente se sono giusti. */
export const scartoHTML = (posti: number, persone: number): string => {
  const d = posti - persone;
  return d ? `<i class="tv-d${d < 0 ? " is-meno" : ""}">${d > 0 ? "+" : "−"}${Math.abs(d)}</i>` : "";
};

const ICO_GIU = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';

let domanda: ((d: DomandaTavolo) => Promise<RispostaTavolo | null>) | null = null;
export function scegliTavolo(d: DomandaTavolo): Promise<RispostaTavolo | null> { return (domanda ??= avvia())(d); }

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): (d: DomandaTavolo) => Promise<RispostaTavolo | null> {
  const overlay = document.getElementById("tv-overlay") as HTMLDivElement;
  const info = document.getElementById("tv-info") as HTMLDivElement;
  const filtri = document.getElementById("tv-zone") as HTMLDivElement;
  const lista = document.getElementById("tv-lista") as HTMLDivElement;
  let caso: DomandaTavolo | null = null;
  let rispondi: ((r: RispostaTavolo | null) => void) | null = null;
  let zona = "";
  /** Quanti gradini sono aperti. 0 = da decidere (`gradiniAperti`). */
  let aperti = 0;

  const fine = (r: RispostaTavolo | null) => {
    overlay.hidden = true;
    rispondi?.(r);
    rispondi = null;
  };

  function tessera(o: Opzione, d: DomandaTavolo): string {
    const scelto = stessiTavoli(o.ids, d.attuali);
    const st = statoTavoli(o.ids, d.impegni, d.arrivo, d.durata);
    const occupato = st.tipo === "occupato" && !scelto;
    const finoA = st.tipo === "fino" ? tr("res.tab.until").replace("{h}", hhmm(st.fino)) : "";
    const sotto = occupato ? esc(tr("res.tableTaken"))
      : st.tipo === "fino" ? (o.ids.length > 1 ? esc(finoA) : `→ ${hhmm(st.fino)}`)
      : `${ICONA_PERSONE}${o.posti}${scartoHTML(o.posti, d.persone)}`;
    const cls = [`x${Math.min(o.ids.length, 4)}`, scelto ? "is-on" : "", occupato ? "is-busy" : "", st.tipo === "fino" ? "is-fino" : ""].filter(Boolean).join(" ");
    const voce = `${o.nomi.join(" + ")}, ${scriviPosti(o.posti)}${occupato ? `, ${tr("res.tableTaken")}` : finoA ? `, ${finoA}` : ""}`;
    return `<button type="button" class="tv-q ${cls}" data-ids="${esc(o.ids.join(","))}" aria-label="${esc(voce)}" aria-pressed="${scelto}"${occupato ? " disabled" : ""}>` +
      `<span class="n">${o.nomi.map(esc).join(" + ")}</span><span class="p">${sotto}</span></button>`;
  }

  function gruppo(g: Gradino, d: DomandaTavolo): string {
    const meno = d.persone - g.distanza, piu = d.persone + g.distanza;
    const titolo = tr(g.distanza === 0 ? "sal.seat.perfect" : g.distanza === 1 ? "res.tab.near1" : "res.tab.near2");
    const quanti = g.distanza === 0 || meno < 1 ? scriviPosti(piu) : tr("res.tab.or").replace("{a}", String(meno)).replace("{b}", String(piu));
    // Le sezioni sempre nello stesso ordine, quello di Réglages.
    const ordine = resa.cfg.zones ?? [];
    const zone = [...new Set(g.opzioni.map((o) => o.zone))].sort((a, b) => ordine.indexOf(a) - ordine.indexOf(b));
    const corpo = zone.map((z) =>
      `${zone.length > 1 || !zona ? `<div class="tv-z">${esc(z)}</div>` : ""}<div class="tv-g">${g.opzioni.filter((o) => o.zone === z).map((o) => tessera(o, d)).join("")}</div>`).join("")
      || `<div class="tv-zero">${ICONA_TAVOLO}<span>${esc(tr("res.tab.none").replace("{s}", scriviPosti(d.persone)))}</span></div>`;
    return `<section class="tv-gr tv-gr-${g.distanza}"><h3 class="tv-t">${esc(titolo)} <small>${esc(quanti)}</small></h3>${corpo}</section>`;
  }

  function disegna() {
    if (!caso) return;
    const d = caso;
    const tavoli = tavoliDellaSala();
    const zone = (resa.cfg.zones ?? []).filter((z) => tavoli.some((t) => t.zone === z));
    filtri.hidden = zone.length < 2;
    filtri.innerHTML = ["", ...zone].map((z) =>
      `<button type="button" class="rh-filter${z === zona ? " is-on" : ""}" data-z="${esc(z)}">${esc(z || tr("sala.all"))}</button>`).join("");
    const passi = gradini(opzioniTavoli(tavoli.filter((t) => !zona || t.zone === zona), resa.piano.legami), d.persone);
    aperti ||= gradiniAperti(passi, (o) => statoTavoli(o.ids, d.impegni, d.arrivo, d.durata).tipo !== "occupato");
    const prossimo = passi[aperti];
    const altri = !prossimo ? "" : `<button type="button" class="tv-altri" id="tv-altri">${
      esc(tr(aperti === 1 ? "res.tab.other" : "res.tab.see2"))}${ICO_GIU}</button>`;
    lista.innerHTML = passi.slice(0, aperti).map((g) => gruppo(g, d)).join("") + altri;
  }

  collegaChiusura(overlay, () => fine(null));
  filtri.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(".rh-filter");
    if (!b) return;
    zona = b.dataset.z ?? "";
    aperti = 0;
    disegna();
  });
  lista.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("#tv-altri")) {
      aperti += 1;
      disegna();
      lista.querySelector(".tv-gr:last-of-type")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    const b = t.closest<HTMLButtonElement>(".tv-q");
    if (b && !b.disabled) fine({ ids: (b.dataset.ids ?? "").split(",").filter(Boolean) });
  });
  document.getElementById("tv-auto")?.addEventListener("click", () => fine("auto"));
  document.getElementById("tv-senza")?.addEventListener("click", () => fine({ ids: [] }));

  return (d) => {
    rispondi?.(null);
    caso = d;
    zona = d.zona;
    aperti = 0;
    info.innerHTML = `<span>${ICONA_PERSONE}<b>${d.persone} ${esc(tr("res.pers"))}</b></span>` +
      `<span>${ICONA_OROLOGIO}<b>${hhmm(d.arrivo)}–${hhmm((d.arrivo + d.durata) % 1440)}</b></span>`;
    disegna();
    mostraModale(overlay);
    return new Promise((ok) => { rispondi = ok; });
  };
}
