/**
 * IL MODALE DI UNA NOTA della lavagnetta (2/1/2027, roadmap M12).
 *
 *     <ModaleNota lang={lang} />             nel markup della pagina
 *     apriNuovaNota();  modificaNota(nota);  nello script
 *     quandoNoteCambiano((nota, nuova) => …)
 *
 * La stessa finestra scrive e corregge: cambia il verbo e un id. L'elenco
 * delle note lo tiene chi la apre; qui si salva UNA nota e si dice quale.
 */
import { esc } from "../../esc";
import { authFresh } from "../auth";
import { coloreDi, iniziali } from "../avatarRegole";
import { creaDatepicker } from "../datepicker";
import { LOC, tr } from "../lingua";
import { collegaChiusura, mostraModale } from "../modale";
import { etichette } from "../noteRegole";
import { leggiSquadra, squadra } from "./squadra";

export interface Nota {
  id: string; content: string; author: string | null; done: boolean; created_at: string; tags?: string[] | null;
  /** Quando e' stata spuntata (#78), e da chi (#79): non e' `author`, che e'
   *  chi l'ha scritta. */
  done_at?: string | null;
  done_by?: string | null;
  /** A chi tocca (#81): l'id in `team` e il nome al momento. */
  assigned_to?: string | null;
  assigned_name?: string | null;
  /** Quando va fatta, e ogni quanto torna (#80). */
  due_at?: string | null;
  repeat?: { ogni?: string; ora?: string; dow?: number; dom?: number; mese?: number } | null;
}

export interface OpzioniNota {
  /** Le note che ci sono gia': le loro etichette si ripropongono. Senza, si
   *  leggono dal server. */
  note?: Nota[];
  /** Il locale e' chiuso quel giorno? Il calendario lo SEGNA, non lo vieta. */
  chiuso?: (iso: string) => boolean;
}

type Ascoltatore = (nota: Nota, nuova: boolean) => unknown;
const ascoltatori = new Set<Ascoltatore>();
export function quandoNoteCambiano(fn: Ascoltatore): () => void {
  ascoltatori.add(fn);
  return () => ascoltatori.delete(fn);
}

let apri: ((n: Nota | null, opz: OpzioniNota) => void) | null = null;
export function apriNuovaNota(opz: OpzioniNota = {}): void { (apri ??= avvia())(null, opz); }
export function modificaNota(n: Nota, opz: OpzioniNota = {}): void { (apri ??= avvia())(n, opz); }

/** ⚠️ Lo stesso numero di `MAX_TAG` in `api/admin/notes.ts`, che e' quello che
 *  DECIDE (taglia le eccedenti). Qui ci si ferma prima e lo si dice. */
const MAX_TAG = 5;
/** I nomi di giorni e mesi li sa gia' il browser: niente chiavi da tradurre. */
const nomeGiorno = (dow: number): string =>
  new Intl.DateTimeFormat(LOC, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, dow)));
const nomeMese = (m: number): string =>
  new Intl.DateTimeFormat(LOC, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, m - 1, 15)));

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): (n: Nota | null, opz: OpzioniNota) => void {
  const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
  const overlay = el<HTMLDivElement>("nt-overlay");
  const titolo = el("nt-title");
  const testo = el<HTMLTextAreaElement>("nt-testo");
  const salva = el<HTMLButtonElement>("nt-save");
  const msg = el("nt-msg");
  const tagsBox = el("nt-tags");
  const tagPiu = el<HTMLButtonElement>("nt-tag-piu");
  const rigaNew = el("nt-new");
  const tagNew = el<HTMLInputElement>("nt-tag-new");
  const swChi = el<HTMLInputElement>("nt-chi-on");
  const boxChi = el("nt-chi");
  const panQuando = el("nt-quando");
  const giorno = el<HTMLInputElement>("nt-due");
  const giornoOra = el<HTMLInputElement>("nt-due-ora");
  const panRipeti = el("nt-ripeti");
  const selOgni = el<HTMLSelectElement>("nt-ogni");
  const selDow = el<HTMLSelectElement>("nt-dow");
  const selDom = el<HTMLSelectElement>("nt-dom");
  const selMese = el<HTMLSelectElement>("nt-mese");
  const campoOra = el<HTMLInputElement>("nt-ora");
  /** ⚠️ Il fuso del RISTORANTE, non del browser. La scadenza si salva
   *  nell'ora del locale: rileggendola in quella del telefono, correggere una
   *  parola da un altro fuso spostava l'ora della nota. */
  const fuso = document.querySelector<HTMLElement>("[data-tz]")?.dataset.tz || "Europe/Brussels";

  let chiuso: ((iso: string) => boolean) | undefined;
  let modificaId: string | null = null;
  const tagSel = new Set<string>();
  /** Chi e' scelto. ⚠️ Una variabile e non il DOM: la griglia si ridisegna
   *  quando la rubrica arriva, e la scelta si perderebbe proprio li'. */
  let chiSel = "";

  // Niente passato: una scadenza di ieri non e' una scadenza.
  const dp = creaDatepicker({ loc: LOC, dow: tr("res.dowInitials").split(","), chiuso: (iso) => chiuso?.(iso) ?? false });
  dp.collega(giorno);

  // ---------- Le etichette ----------
  const pastiglie = (): HTMLButtonElement[] => [...tagsBox.querySelectorAll<HTMLButtonElement>(".nt-tag[data-tag]")];
  function accendi(): void {
    for (const b of pastiglie()) b.classList.toggle("is-on", tagSel.has(b.dataset.tag ?? ""));
    panQuando.hidden = !tagSel.has("important");
    panRipeti.hidden = !tagSel.has("recurrent");
  }
  /** ⚠️ PRIMA del «+ etichetta»: quello apre il campo, e in mezzo alle altre
   *  sembrerebbe un'etichetta che non si accende. */
  function pastiglia(x: string): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "nt-tag";
    b.dataset.tag = x;
    b.dataset.usato = "1";
    b.textContent = x;
    return tagsBox.insertBefore(b, tagPiu);
  }
  function proponi(note: Nota[]): void {
    const gia = new Set(pastiglie().map((b) => (b.dataset.tag ?? "").toLowerCase()));
    for (const x of etichette(note)) if (!gia.has(x.toLowerCase())) pastiglia(x);
    accendi();
  }
  async function leggiNote(): Promise<Nota[]> {
    try {
      const res = await fetch("/api/admin/notes", { headers: await authFresh() });
      return res.ok ? (((await res.json()) as { notes?: Nota[] }).notes ?? []) : [];
    } catch { return []; }
  }
  function metteTag(x: string): void {
    const gia = pastiglie().find((b) => (b.dataset.tag ?? "").toLowerCase() === x.toLowerCase());
    const chiave = gia?.dataset.tag ?? x;
    if (!tagSel.has(chiave) && tagSel.size >= MAX_TAG) {
      msg.textContent = tr("home.noteTagMax").replace("{n}", String(MAX_TAG));
      return;
    }
    if (!gia) pastiglia(x);
    tagSel.add(chiave);
  }
  /** Le etichette scritte a mano, UNA O PIU' separate da virgola. Si leggono
   *  anche salvando: chi scrive «metro» e preme «Aggiungi» l'ha scritta. */
  function leggiTagScritti(): void {
    for (const grezzo of tagNew.value.split(",")) {
      const x = grezzo.replace(/\s+/g, " ").trim().slice(0, 24);
      if (x) metteTag(x);
    }
    tagNew.value = "";
    accendi();
  }
  tagsBox.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLButtonElement>(".nt-tag")?.dataset.tag;
    if (!t) return;
    if (tagSel.has(t)) tagSel.delete(t); else metteTag(t);
    accendi();
  });
  tagPiu.addEventListener("click", () => { rigaNew.hidden = false; tagNew.focus(); });
  el("nt-tag-add").addEventListener("click", leggiTagScritti);
  // Invio qui vuol dire «questa etichetta e' finita», non «salva la nota».
  tagNew.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    leggiTagScritti();
  });

  // ---------- A chi tocca: le facce, non un menu' a tendina ----------
  function disegnaChi(): void {
    if (!squadra().length) {
      boxChi.innerHTML = `<p class="nt-vuoto">${esc(tr("home.noteTeamNone"))}</p>` +
        `<a class="btn btn-sm" href="/admin/settings?tab=team">${esc(tr("home.noteTeamAdd"))}</a>`;
      return;
    }
    // Le iniziali ci sono SEMPRE e la foto ci sta sopra: se non carica,
    // `onerror` la toglie e sotto c'e' gia' da vedere.
    boxChi.innerHTML = `<div class="nt-chi-grid">${squadra().map((p) =>
      `<button type="button" class="nt-p${p.id === chiSel ? " is-on" : ""}" data-chi="${esc(p.id)}">` +
      `<span class="j-av" style="background:${coloreDi(p.name)}">${esc(iniziali(p.name))}` +
      (p.foto ? `<img src="${esc(p.foto)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()" />` : "") +
      `</span><span class="n">${esc(p.name)}</span></button>`).join("")}</div>`;
  }
  /** Prima col poco che si ha, poi di nuovo quando la rubrica arriva. */
  function mostraChi(): void {
    boxChi.hidden = !swChi.checked;
    if (boxChi.hidden) return;
    disegnaChi();
    void leggiSquadra().then(disegnaChi);
  }
  swChi.addEventListener("change", () => {
    // ⚠️ Spegnendo si DIMENTICA la scelta: una faccia accesa sotto un
    // interruttore spento verrebbe salvata lo stesso.
    if (!swChi.checked) chiSel = "";
    mostraChi();
  });
  boxChi.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>(".nt-p");
    if (!b) return;
    chiSel = b.dataset.chi ?? "";
    disegnaChi();
  });

  // ---------- Ogni quanto torna ----------
  for (let g = 1; g <= 7; g++) selDow.add(new Option(nomeGiorno(g), String(g)));
  for (let d = 1; d <= 31; d++) selDom.add(new Option(String(d), String(d)));
  for (let m = 1; m <= 12; m++) selMese.add(new Option(nomeMese(m), String(m)));
  /** Le caselle che servono alla regola. Le altre si nascondono e basta: chi
   *  torna indietro ritrova quello che aveva scelto. */
  function aggiornaRipeti(): void {
    const o = selOgni.value;
    selDow.hidden = o !== "settimana";
    selDom.hidden = o !== "mese" && o !== "anno";
    selMese.hidden = o !== "anno";
  }
  selOgni.addEventListener("change", aggiornaRipeti);
  function regola(): Nota["repeat"] {
    if (panRipeti.hidden) return null;
    const ogni = selOgni.value, ora = campoOra.value || "09:00";
    if (ogni === "settimana") return { ogni, ora, dow: Number(selDow.value) };
    if (ogni === "mese") return { ogni, ora, dom: Number(selDom.value) };
    if (ogni === "anno") return { ogni, ora, dom: Number(selDom.value), mese: Number(selMese.value) };
    return { ogni: "giorno", ora };
  }

  // ---------- Salvare ----------
  const chiudi = (): void => { overlay.hidden = true; dp.chiudi(); };
  collegaChiusura(overlay, chiudi, dp.aperto);

  salva.addEventListener("click", async () => {
    const content = testo.value.trim();
    if (!content) { testo.focus(); return; }
    msg.textContent = "";
    leggiTagScritti();
    salva.disabled = true;
    try {
      const id = modificaId;
      const res = await fetch("/api/admin/notes", {
        method: id ? "PUT" : "POST",
        headers: await authFresh(),
        body: JSON.stringify({
          ...(id ? { id } : {}),
          content, tags: [...tagSel],
          assigned_to: (swChi.checked && chiSel) || null,
          // ⚠️ L'ora viaggia COM'E' SCRITTA, senza fuso: e' il server a
          // metterla in quello del locale. E `dataset.iso`, non `.value`.
          due_at: panQuando.hidden || !giorno.dataset.iso ? null : `${giorno.dataset.iso}T${giornoOra.value || "12:00"}`,
          repeat: regola(),
        }),
      });
      const j = (await res.json().catch(() => ({}))) as { note?: Nota; error?: string };
      if (!res.ok || !j.note) { msg.textContent = j.error || `${tr("home.addFailed")} (HTTP ${res.status})`; return; }
      chiudi();
      for (const fn of ascoltatori) void fn(j.note, !id);
    } catch {
      msg.textContent = tr("common.netErr");
    } finally {
      salva.disabled = false;
    }
  });

  /**
   * ⚠️ Ogni apertura riempie TUTTO, anche i campi vuoti: altrimenti la nota
   * nuova nascerebbe con la scadenza e le etichette dell'ultima aperta —
   * campi che nessuno ha toccato e che si salvano lo stesso.
   */
  return (n, opz) => {
    chiuso = opz.chiuso;
    modificaId = n?.id ?? null;
    msg.textContent = "";
    testo.value = n?.content ?? "";

    tagSel.clear();
    for (const t of Array.isArray(n?.tags) ? n.tags : []) tagSel.add(String(t));
    for (const b of pastiglie()) if (b.dataset.usato) b.remove();
    proponi([...(n ? [n] : []), ...(opz.note ?? [])]);
    if (!opz.note) void leggiNote().then(proponi);
    rigaNew.hidden = true;
    tagNew.value = "";

    dp.metti(giorno, n?.due_at ? new Date(n.due_at).toLocaleDateString("en-CA", { timeZone: fuso }) : "");
    giornoOra.value = n?.due_at
      ? new Date(n.due_at).toLocaleTimeString("en-GB", { timeZone: fuso, hour: "2-digit", minute: "2-digit" })
      : "12:00";

    const r = n?.repeat;
    selOgni.value = String(r?.ogni ?? "giorno");
    campoOra.value = String(r?.ora ?? "09:00");
    selDow.value = String(r?.dow ?? 1);
    selDom.value = String(r?.dom ?? 1);
    selMese.value = String(r?.mese ?? 1);
    aggiornaRipeti();

    chiSel = String(n?.assigned_to ?? "");
    swChi.checked = !!chiSel;
    mostraChi();

    titolo.textContent = tr(n ? "home.editNote" : "home.newNote");
    salva.textContent = tr(n ? "common.save" : "common.add");
    mostraModale(overlay);
    // Toccando una nota si legge: il cursore (e la tastiera del telefono)
    // solo per una nuova.
    if (!n) testo.focus();
  };
}
