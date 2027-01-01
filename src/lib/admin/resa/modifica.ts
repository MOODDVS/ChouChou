/**
 * IL MODALE «NUOVA / MODIFICA PRENOTAZIONE» (1/1/2027, roadmap M12).
 *
 *     <ModaliPrenotazione lang={lang} />          nel markup della pagina
 *     apriNuovaPrenotazione({ giorno });          nello script
 *     modificaPrenotazione(prenotazione);
 *
 * Il guscio e' `components/admin/modali/ModalePrenotazione.astro`. Il modale
 * si legge da se' quello che gli serve (`dati.ts`) e, salvato, avvisa chi
 * mostra le prenotazioni (`azioni.ts`): non sa su quale pagina si trova.
 */
import { esc } from "../../esc";
import { LINGUE_WIDGET } from "../../reservationI18n";
import { PREFISSI, separaPrefisso } from "../../prefissi";
import { CLIENT } from "../../../config/client";
import { authFresh } from "../auth";
import { collegaChiusura, mostraModale } from "../modale";
import { minutiDa } from "../resaStato";
import { avvisa } from "../toast";
import { prenotazioniCambiate } from "./azioni";
import { calendarioPrenotazioni } from "./calendario";
import {
  attivoSpeciale, giornoResa, hhmm, holdDi, holdR, isoOggi, isoPiuGiorni, minutiOra,
  preparaPrenotazioni, RAGIONE_FR, resa, serveGiorno, serviziInMinuti, tr,
} from "./dati";
import type { Resa } from "./tipi";

type Apri = (r?: Resa, giorno?: string) => void;
let apri: Apri | null = null;

/** Il giorno proposto e' oggi, se non se ne chiede un altro. */
export async function apriNuovaPrenotazione(opz: { giorno?: string } = {}): Promise<void> {
  await preparaPrenotazioni();
  (apri ??= avvia())(undefined, opz.giorno);
}
export async function modificaPrenotazione(r: Resa): Promise<void> {
  await preparaPrenotazioni();
  (apri ??= avvia())(r);
}

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): Apri {
  // ---- Prenotazione manuale (walk-in / telefono), stile widget ----
  const mOverlay = document.getElementById("m-overlay") as HTMLDivElement;
  const mMsg = document.getElementById("m-msg") as HTMLSpanElement;
  const mSave = document.getElementById("m-save") as HTMLButtonElement;
  const campo = (id: string) => document.getElementById(id) as HTMLInputElement;
  // Il calendario condiviso, che sa quali giorni sono chiusi o pieni.
  const dp = calendarioPrenotazioni();
  function nmSetData(iso: string) {
    dp.metti(campo("m-date"), iso);
    nmRenderGiorni();
    nmRenderOre();
  }

  const mPrefix = document.getElementById("m-prefix") as HTMLSelectElement;
  const PREFISSO_DEFAULT = PREFISSI.find((pf) => pf.code === CLIENT.paese)?.dial ?? PREFISSI[0].dial;
  mPrefix.innerHTML = PREFISSI.map(
    (pf) => `<option value="${pf.dial}" title="${pf.nome}">${pf.flag} ${pf.dial}</option>`
  ).join("");
  mPrefix.value = PREFISSO_DEFAULT;
  // Lingua cliente: mostro solo le lingue pubbliche del sito; le altre
  // dietro un pulsante "+N". Etichetta = sigla (IT, FR...) + bandiera.
  const mLang = document.getElementById("m-lang") as HTMLDivElement;
  const mLangPublic = new Set((mLang.dataset.public || "fr").split(",").filter(Boolean));
  const mLangDefault = LINGUE_WIDGET.some((l) => l.code === (mLang.dataset.default || "")) ? (mLang.dataset.default as string) : "fr";
  const mLangExtra = LINGUE_WIDGET.filter((l) => !mLangPublic.has(l.code));
  let mLangCurrent = mLangDefault;
  let mLangExpanded = false;
  function mLangBtn(l: { code: string; label: string; flag: string }) {
    return `<button type="button" class="nm-lang${l.code === mLangCurrent ? " is-on" : ""}" data-lang="${l.code}" title="${l.label}"><span class="nm-lang-flag">${l.flag}</span>${l.code.toUpperCase()}</button>`;
  }
  function mLangRender() {
    const lista = mLangExpanded ? LINGUE_WIDGET : LINGUE_WIDGET.filter((l) => mLangPublic.has(l.code));
    let html = lista.map(mLangBtn).join("");
    if (!mLangExpanded && mLangExtra.length) {
      html += `<button type="button" class="nm-lang nm-lang-more" id="m-lang-more" title="${tr("res.moreLangs")}">+${mLangExtra.length}</button>`;
    }
    mLang.innerHTML = html;
  }
  function mLangGet(): string { return mLangCurrent; }
  function mLangSet(code: string) {
    mLangCurrent = LINGUE_WIDGET.some((l) => l.code === code) ? code : "fr";
    if (mLangExtra.some((l) => l.code === mLangCurrent)) mLangExpanded = true;
    mLangRender();
  }
  mLangRender();
  mLang.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest(".nm-lang-more")) { mLangExpanded = true; mLangRender(); return; }
    const b = (e.target as HTMLElement).closest(".nm-lang") as HTMLElement | null;
    if (!b || !b.dataset.lang) return;
    mLangCurrent = b.dataset.lang;
    mLangRender();
  });
  // "+33 6…" o "0033…" digitato nel numero → prefisso in tendina, numero pulito
  campo("m-tel").addEventListener("input", () => {
    const tel = campo("m-tel");
    const sep = separaPrefisso(tel.value);
    if (!sep) return;
    mPrefix.value = sep.dial;
    tel.value = sep.resto;
  });

  // ---- Typeahead clienti: digitando nome o cognome propone i clienti
  //      già in DB (tabella clients + prenotazioni passate). Al click
  //      precompila nome, cognome, telefono ed email. ----
  const nmTa = document.getElementById("nm-ta") as HTMLDivElement;
  type TaClient = { name: string; first_name: string; last_name: string; email: string; phone: string; blocked?: boolean };
  let taItems: TaClient[] = [];
  let taActive = -1;
  let taTimer = 0;
  let taSeq = 0;
  function taHide() { nmTa.style.display = "none"; taItems = []; taActive = -1; }
  function taRender() {
    if (!taItems.length) { taHide(); return; }
    nmTa.innerHTML = taItems.map((c, i) => {
      const sub = [c.phone, c.email].filter(Boolean).join(" · ");
      const blk = c.blocked ? `<span class="nm-ta-block">${esc(tr("cli.blockedShort"))}</span>` : "";
      return `<button type="button" class="nm-ta-item${i === taActive ? " is-active" : ""}" data-i="${i}"><span class="nm-ta-name">${esc(c.name)} ${blk}</span>${sub ? `<span class="nm-ta-sub">${esc(sub)}</span>` : ""}</button>`;
    }).join("");
    nmTa.style.display = "block";
  }
  function taPick(c: TaClient) {
    campo("m-fname").value = c.first_name || "";
    campo("m-lname").value = c.last_name || "";
    campo("m-email").value = c.email || "";
    mPrefix.value = PREFISSO_DEFAULT;
    campo("m-tel").value = "";
    if (c.phone) {
      const sep = separaPrefisso(c.phone);
      if (sep) { mPrefix.value = sep.dial; campo("m-tel").value = sep.resto; }
      else { campo("m-tel").value = c.phone; }
    }
    taHide();
  }
  async function taCerca(term: string) {
    const seq = ++taSeq;
    try {
      const res = await fetch("/api/admin/reservations?client_search=" + encodeURIComponent(term), { headers: await authFresh() });
      if (!res.ok) return;
      const j = (await res.json()) as { clients?: TaClient[] };
      if (seq !== taSeq) return; // risposta obsoleta
      if (mOverlay.hidden) return;
      taItems = j.clients ?? [];
      taActive = -1;
      taRender();
    } catch { /* rete: nessun suggerimento */ }
  }
  function taOnInput() {
    window.clearTimeout(taTimer);
    const fn = campo("m-fname").value.trim();
    const ln = campo("m-lname").value.trim();
    const term = fn.length >= ln.length ? fn : ln;
    if (term.length < 2) { taHide(); return; }
    taTimer = window.setTimeout(() => void taCerca(term), 250);
  }
  ["m-fname", "m-lname"].forEach((id) => {
    campo(id).addEventListener("input", taOnInput);
    campo(id).addEventListener("keydown", (e) => {
      if (nmTa.style.display === "none") return;
      if (e.key === "ArrowDown") { e.preventDefault(); taActive = Math.min(taActive + 1, taItems.length - 1); taRender(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); taActive = Math.max(taActive - 1, 0); taRender(); }
      else if (e.key === "Enter") { if (taActive >= 0 && taItems[taActive]) { e.preventDefault(); taPick(taItems[taActive]); } }
      else if (e.key === "Escape") { taHide(); }
    });
  });
  nmTa.addEventListener("mousedown", (e) => {
    // mousedown (non click): evita il blur del campo prima della scelta
    const b = (e.target as HTMLElement).closest(".nm-ta-item") as HTMLElement | null;
    if (!b) return;
    e.preventDefault();
    const i = Number(b.dataset.i);
    if (taItems[i]) taPick(taItems[i]);
  });
  document.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest(".nm-ta-anchor")) return;
    taHide();
  });

  let nmTipo: "walkin" | "phone" = "walkin";
  function nmRenderTipo() {
    (document.getElementById("nm-walkin") as HTMLButtonElement).classList.toggle("is-on", nmTipo === "walkin");
    (document.getElementById("nm-phone") as HTMLButtonElement).classList.toggle("is-on", nmTipo === "phone");
    campo("m-fname").placeholder = tr("ord.firstName");
    campo("m-lname").placeholder = tr("ord.lastNameReq");
    campo("m-tel").placeholder = nmTipo === "phone" ? tr("res.phoneReq") : tr("ord.phone");
  }
  (document.getElementById("nm-walkin") as HTMLButtonElement).addEventListener("click", () => {
    nmTipo = "walkin";
    nmRenderTipo();
  });
  (document.getElementById("nm-phone") as HTMLButtonElement).addEventListener("click", () => {
    nmTipo = "phone";
    nmRenderTipo();
  });

  let nmChaise = false;
  let nmCalme = false;
  let nmBiz = false;
  let nmAnniv = false;
  let nmEvent = false;
  function nmRenderOpts() {
    (document.getElementById("m-opt-chaise") as HTMLButtonElement).classList.toggle("is-on", nmChaise);
    (document.getElementById("m-opt-calme") as HTMLButtonElement).classList.toggle("is-on", nmCalme);
    (document.getElementById("m-opt-biz") as HTMLButtonElement).classList.toggle("is-on", nmBiz);
    (document.getElementById("m-opt-anniv") as HTMLButtonElement).classList.toggle("is-on", nmAnniv);
    (document.getElementById("m-opt-event") as HTMLButtonElement).classList.toggle("is-on", nmEvent);
    (document.getElementById("m-soc-row") as HTMLDivElement).hidden = !nmBiz;
  }
  (document.getElementById("m-opt-chaise") as HTMLButtonElement).addEventListener("click", () => {
    nmChaise = !nmChaise;
    nmRenderOpts();
  });
  (document.getElementById("m-opt-calme") as HTMLButtonElement).addEventListener("click", () => {
    nmCalme = !nmCalme;
    nmRenderOpts();
  });
  (document.getElementById("m-opt-biz") as HTMLButtonElement).addEventListener("click", () => {
    nmBiz = !nmBiz;
    nmRenderOpts();
  });
  (document.getElementById("m-opt-anniv") as HTMLButtonElement).addEventListener("click", () => {
    nmAnniv = !nmAnniv;
    nmRenderOpts();
  });
  (document.getElementById("m-opt-event") as HTMLButtonElement).addEventListener("click", () => {
    nmEvent = !nmEvent;
    nmRenderOpts();
  });

  let nmServIdx = 0;
  let nmServKey = ""; // key del service attivo (tab visibili = servizi filtrati)
  let nmServPref = ""; // key da riselezionare all'apertura (modalità edit)
  let nmEditId: string | null = null; // id della prenotazione in modifica
  let nmSrcEditable = true; // il tipo walk-in/téléphone è modificabile
  let nmEspanso = false; // orari: mostra oltre le prime 3 righe
  let nmHeure = "";
  let nmPers = 2;

  let nmTavSel = new Set<string>(); // tavoli scelti a mano nel modale
  let nmOverride = false;               // staff ha premuto "Cambia" (override in auto)
  let nmTavProposti: string[] = [];     // id tavoli dell'ultima proposta/anteprima
  /** Il piano della sala, sempre quello di adesso (`dati.ts`). */
  const piano = resa.piano;

  let nmMsgResto = "";
  function nmAggiornaAvviso() {
    const el = document.getElementById("nm-warn") as HTMLElement | null;
    if (!el) return;
    const msg: string[] = [];
    if (piano.max && piano.max.size > 0) {
      let max = 0;
      if (nmZone) max = piano.max.get(nmZone) ?? 0;
      else for (const val of piano.max.values()) max = Math.max(max, val);
      if (max > 0 && nmPers > max) {
        msg.push(`⚠ ${tr("res.noTableCombo")} ${nmPers} ${tr("res.pers")}${nmZone ? ` ${tr("res.inZone")} ${nmZone}` : ""} (max ${max} ${tr("res.together")}) — ${tr("res.canStillSave")}.`);
      }
    }
    if (nmMsgResto) msg.push(nmMsgResto);
    if (msg.length) {
      el.innerHTML = msg.map((m) => m.replace(/&/g, "&amp;").replace(/</g, "&lt;")).join("<br />");
      el.style.display = "";
    } else {
      el.style.display = "none";
    }
  }
  let nmZone = "";

  function nmRenderGiorni() {
    const v = campo("m-date").dataset.iso ?? "";
    (document.getElementById("nm-auj") as HTMLButtonElement).classList.toggle("is-on", v === isoOggi());
    (document.getElementById("nm-dem") as HTMLButtonElement).classList.toggle("is-on", v === isoPiuGiorni(isoOggi(), 1));
  }

  function nmRenderOre() {
    nmAggiornaAvviso();
    // Oggi: si mostrano solo gli orari non ancora passati (fuso del
    // ristorante); lo slot in corso resta selezionabile per i walk-in.
    // Ogni service usa il SUO créneau e la SUA durée d'occupation.
    const selIso = campo("m-date").dataset.iso ?? "";
    const oggiSel = selIso === isoOggi() && !nmEditId;
    const datiGiorno = nmReseDel(selIso);
    const spOpen = datiGiorno?.spOpen ?? false;
    const spServ = spOpen ? (datiGiorno?.spServ ?? null) : null;
    const servizi = serviziInMinuti()
      // Service attivo quel giorno della settimana (jour spécial ouvert = tutti)
      .filter((sv) => (spOpen ? attivoSpeciale(sv, spServ) : serveGiorno(sv, selIso)))
      .map((sv) => {
        const soglia = oggiSel ? minutiOra() - sv.slot : -1;
        const slots: string[] = [];
        for (let m = sv.da; m <= sv.a; m += sv.slot) if (m >= soglia) slots.push(hhmm(m));
        return { ...sv, slots };
      })
      .filter((sv) => sv.slots.length > 0);
    if (nmServPref) {
      const i = servizi.findIndex((sv) => sv.key === nmServPref);
      if (i >= 0) nmServIdx = i;
      nmServPref = "";
    }
    if (nmServIdx >= servizi.length) nmServIdx = 0;
    const stabs = document.getElementById("nm-stabs") as HTMLDivElement;
    stabs.hidden = !(servizi.length > 1);
    const svChiusiGiorno = (datiGiorno?.svCh ?? []).map((c) => c.service_key);
    const ICO_SV_CHIUSO =
      '<svg class="nm-tab-closed" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><line x1="5.8" y1="5.8" x2="18.2" y2="18.2" /></svg>';
    stabs.innerHTML = servizi
      .map((sv, i) => {
        const chiuso = svChiusiGiorno.includes(sv.key);
        return `<button type="button" class="nm-pill${i === nmServIdx ? " is-on" : ""}" data-i="${i}"${chiuso ? ` title="${tr("res.closedPublicDay")}"` : ""}>${esc(sv.label)}${chiuso ? ICO_SV_CHIUSO : ""}</button>`;
      })
      .join("");
    // Con un solo service ma chiuso, i tab restano visibili (per l'icona)
    if (svChiusiGiorno.some((k) => servizi.some((sv) => sv.key === k))) stabs.hidden = false;
    // Banner sotto i tab quando il service ATTIVO è chiuso al pubblico
    const chSv = (datiGiorno?.svCh ?? []).find((c) => c.service_key === (servizi[nmServIdx]?.key ?? ""));
    const noteEl = document.getElementById("nm-closed-note") as HTMLDivElement;
    if (chSv) {
      noteEl.hidden = false;
      noteEl.textContent = `${tr("res.serviceClosedPublic")} — ${RAGIONE_FR[chSv.reason] ?? chSv.reason}. ${tr("res.widgetNoBookings")}`;
    } else {
      noteEl.hidden = true;
    }
    const att = servizi[nmServIdx];
    nmServKey = att?.key ?? "";
    if (nmHeure && !att?.slots.includes(nmHeure)) nmHeure = "";
    // Orari pieni: occupazione (prenotazioni che si sovrappongono allo
    // slot per la durata del tavolo) + persone scelte > capienza sala
    const reseGiorno = datiGiorno?.rese ?? [];
    const zoneCh = datiGiorno?.zoneCh ?? [];
    // Capienza del giorno: senza i coperti delle sections chiuse
    const capienza =
      (resa.cfg.capacity ?? 0) -
      zoneCh.reduce((t, c) => t + (resa.cfg.zone_seats?.[c.zone] ?? 0), 0);
    const zonaChiusa = nmZone !== "" && zoneCh.some((c) => c.zone === nmZone);
    // Con una section scelta vale anche il SUO limite: le prenotazioni
    // "Indifférent" contano solo sul totale (le piazza il ristoratore)
    const postiZona = nmZone ? (resa.cfg.zone_seats?.[nmZone] ?? 0) : 0;
    const holdNuovo = att?.hold ?? resa.holdMinutes; // durée del service attivo
    const occPerZona = (sMin: number): Map<string, number> => {
      const m = new Map<string, number>();
      for (const rr of reseGiorno) {
        if (nmEditId && rr.id === nmEditId) continue;
        const rMin = minutiDa(rr.heure);
        const rHold = holdR(rr);
        if (rMin < sMin + holdNuovo && rMin + rHold > sMin) {
          const rz = (rr.zone ?? "").trim();
          if (rz) m.set(rz, (m.get(rz) ?? 0) + rr.people);
        }
      }
      return m;
    };
    const slotPieno = (hh: string): boolean => {
      if (zonaChiusa) return true; // section fermée quel giorno: tutto ✕ (bypass possibile)
      // Tutte le sections chiuse: nessun coperto disponibile quel giorno
      if ((resa.cfg.capacity ?? 0) > 0 && capienza <= 0) return true;
      if (capienza <= 0) return false;
      const sMin = minutiDa(hh);
      let occTot = 0;
      let occZona = 0;
      for (const rr of reseGiorno) {
        if (nmEditId && rr.id === nmEditId) continue; // in edit non conta sé stessa
        const rMin = minutiDa(rr.heure);
        const rHold = holdR(rr); // durée del service della prenotazione
        if (rMin < sMin + holdNuovo && rMin + rHold > sMin) {
          occTot += rr.people;
          if (nmZone && (rr.zone ?? "") === nmZone) occZona += rr.people;
        }
      }
      if (occTot + nmPers > capienza) return true;
      if (postiZona > 0 && occZona + nmPers > postiZona) return true;
      if (!nmZone && (resa.cfg.zones ?? []).length > 0) {
        const okz = (resa.cfg.zones ?? []).some(
          (z) => !zoneCh.some((c) => c.zone === z) && (occPerZona(sMin).get(z) ?? 0) + nmPers <= (resa.cfg.zone_seats?.[z] ?? 0)
        );
        if (!okz) return true;
      }
      return false;
    };
    const LIMITE = 12; // 3 righe da 4 colonne
    const tutti = att ? att.slots : [];
    const visibili = nmEspanso ? tutti : tutti.slice(0, LIMITE);
    let html = visibili
      .map((hh) => {
        const pieno = slotPieno(hh);
        return `<button type="button" class="nm-slot${pieno ? " nm-slot-full" : ""}${hh === nmHeure ? " is-on" : ""}" data-h="${hh}"${pieno ? ` title="${tr("res.full")}"` : ""}>${hh}</button>`;
      })
      .join("");
    if (tutti.length > LIMITE) {
      html += `<button type="button" class="nm-more">${nmEspanso ? tr("res.showLess") : tr("res.showAll")}<svg class="nm-more-ico${nmEspanso ? " is-up" : ""}" viewBox="0 0 24 24" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg></button>`;
    }
    if (!att) html = `<p class="nm-noslot">${tr("res.noHourAvail")}</p>`;
    (document.getElementById("nm-slots") as HTMLDivElement).innerHTML = html;

    // Posti RESTANTI all'ora scelta: se nessuna section può ospitare
    // l'intera tavolata → avviso (l'admin può comunque registrare)
    nmMsgResto = "";
    if (nmHeure && capienza > 0) {
      const occ = occPerZona(minutiDa(nmHeure));
      const zoneAperte = (resa.cfg.zones ?? []).filter((z) => !zoneCh.some((c) => c.zone === z));
      const resto = (z: string) => Math.max(0, (resa.cfg.zone_seats?.[z] ?? 0) - (occ.get(z) ?? 0));
      const ok = nmZone
        ? zoneAperte.includes(nmZone) && resto(nmZone) >= nmPers
        : zoneAperte.some((z) => resto(z) >= nmPers);
      if (!ok && zoneAperte.length > 0) {
        const dett = zoneAperte.map((z) => `${z} : ${resto(z)}`).join(" · ");
        nmMsgResto = `⚠ ${tr("res.notEnoughPlaces")} ${nmPers} ${tr("res.pers")} ${tr("home.at")} ${nmHeure}${nmZone ? ` ${tr("res.inZone")} ${nmZone}` : ""} (${tr("res.remaining")} — ${dett}). ${tr("res.canStillSaveCap")}.`;
      }
    }
    nmAggiornaAvviso();
    void nmAggiornaTavoli();
  }

  // Plan de salle: quali tavoli riceverebbe la prenotazione (anteprima
  // live dal server, stesso algoritmo del salvataggio). Contatore per
  // scartare le risposte arrivate fuori ordine.
  let nmTavSeq = 0;
  // Piano sala SPENTO: si prenota per capacità.
  //  Indifferente  -> Posti liberi totali: X / Y  (Y = tutto il ristorante)
  //  Sezione scelta -> Posti liberi <sezione>: X / Y  (Y = capacità sezione)
  function nmRenderCapacita() {
    const el = document.getElementById("nm-tables") as HTMLElement | null;
    if (!el) return;
    el.classList.remove("nm-tables-man");
    const zones = resa.cfg.zones ?? [];
    const selIso = campo("m-date").dataset.iso ?? "";
    const dati = nmReseDel(selIso);
    const hasTime = !!nmHeure && !!selIso;
    const zoneChiuse = (dati?.zoneCh ?? []).map((c) => c.zone);
    // occupazione (persone) per sala e totale alla fascia scelta
    const occ = new Map<string, number>();
    let occTot = 0;
    if (hasTime) {
      const T = minutiDa(nmHeure);
      const holdNew = holdDi(nmServKey || null);
      for (const rr of dati?.rese ?? []) {
        if (nmEditId && rr.id === nmEditId) continue;
        const rMin = minutiDa(rr.heure);
        if (rMin < T + holdNew && rMin + holdR(rr) > T) {
          occTot += rr.people;
          const rz = (rr.zone ?? "").trim();
          if (rz) occ.set(rz, (occ.get(rz) ?? 0) + rr.people);
        }
      }
    }
    let label: string, tot: number, resto: number, chiusa = false;
    if (nmZone) {
      label = `${tr("res.freeSeatsW")} ${esc(nmZone)}:`;
      tot = resa.cfg.zone_seats?.[nmZone] ?? 0;
      chiusa = zoneChiuse.includes(nmZone);
      resto = chiusa ? 0 : Math.max(0, tot - (occ.get(nmZone) ?? 0));
    } else {
      label = `${tr("res.freeSeatsW")} ${tr("res.totalW")}:`;
      tot = zones.length
        ? zones.reduce((sm, z) => sm + (resa.cfg.zone_seats?.[z] ?? 0), 0)
        : (resa.cfg.capacity ?? 0);
      resto = Math.max(0, tot - occTot);
    }
    if (tot <= 0) { el.style.display = "none"; return; }
    const cls = chiusa ? " is-closed" : resto >= nmPers ? "" : " is-ko";
    const val = chiusa ? tr("res.closedF") : `${resto} / ${tot}`;
    // La FINESTRA del tavolo, accanto al numero. Il conteggio non e' «i
    // posti liberi adesso» ma «i posti liberi per tutta la durata di
    // questo tavolo»: senza scriverla, il numero sembra sbagliato ogni
    // volta che una prenotazione vicina entra o esce dalla finestra.
    // Serve anche a vedere a colpo d'occhio se la durata d'occupazione
    // configurata in Réglages e' quella che si crede.
    let finestra = "";
    if (hasTime && !chiusa) {
      const T = minutiDa(nmHeure);
      const fine = T + holdDi(nmServKey || null);
      const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      finestra = `<span class="nm-cap-win">${nmHeure}–${hhmm(fine)}</span>`;
    }
    el.innerHTML = `<span class="nm-tv-lab">${label}</span><span class="nm-cap${cls}">${val}</span>${finestra}`;
    el.classList.add("nm-tables-man");
    el.style.display = "";
  }
  async function nmAggiornaTavoli() {
    const el = document.getElementById("nm-tables") as HTMLElement | null;
    if (!el) return;
    if (!piano.acceso) { nmRenderCapacita(); return; }
    const date = campo("m-date").dataset.iso ?? "";
    // L'ORARIO è obbligatorio prima di poter assegnare un tavolo
    if (!nmHeure || !date) {
      el.classList.remove("nm-tables-man");
      el.innerHTML = `<span class="nm-tv-hint">${tr("res.pickTimeForTable")}</span>`;
      el.style.display = "";
      return;
    }
    // Attribuzione MANUALE (o "Cambia" premuto in auto): chips dei tavoli
    if (!piano.auto || nmOverride) { nmRenderTavoliManuali(); return; }
    el.classList.remove("nm-tables-man");
    if (!piano.max || piano.max.size === 0) { el.style.display = "none"; return; }
    const seq = ++nmTavSeq;
    try {
      const par = new URLSearchParams({ assign: "1", date, heure: nmHeure, people: String(nmPers) });
      if (nmZone) par.set("zone", nmZone);
      if (nmServKey) par.set("service", nmServKey);
      if (nmEditId) par.set("exclude", nmEditId);
      const r = await fetch(`/api/admin/tables?${par}`, { headers: await authFresh() });
      if (seq !== nmTavSeq) return; // nel frattempo è cambiato qualcosa
      if (!r.ok) { el.style.display = "none"; return; }
      const j = await r.json();
      const p = j.proposal as { names: string[]; zone: string } | null;
      const cambia = `<button type="button" class="nm-cambia">${tr("res.change")}</button>`;
      if (p && Array.isArray(p.names) && p.names.length) {
        const nomi = p.names.map((n) => String(n).replace(/&/g, "&amp;").replace(/</g, "&lt;")).join(" + ");
        const z = String(p.zone ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
        // id dei tavoli proposti (per pre-selezionarli nel "Cambia")
        nmTavProposti = p.names
          .map((n) => piano.tavoli.find((t) => t.name === String(n) && (!p.zone || t.zone === String(p.zone)))?.id)
          .filter(Boolean) as string[];
        el.innerHTML = `${tr("res.tablesAssigned")} <b>${nomi}</b>${z ? ` \u00b7 ${z}` : ""}${cambia}`;
        el.style.display = "";
      } else {
        nmTavProposti = [];
        el.innerHTML = `${tr("res.noFreeTable")}${cambia}`;
        el.style.display = "";
      }
    } catch {
      if (seq === nmTavSeq) el.style.display = "none";
    }
  }

  // ---- Attribuzione / cambio MANUALE dei tavoli ----
  let nmTavApri = false;      // elenco dei tavoli aperto («Cambia» premuto)
  // Chiave stabile per confrontare insiemi di tavoli (ordine indifferente)
  const nmKeyIds = (ids: string[]) => [...ids].sort().join(",");
  // Stato disponibilita per tavolo alla fascia scelta:
  //  busy    = prenotazione ATTIVA all'ora scelta (non selezionabile, come prima)
  //  partial = libero all'arrivo ma una prenotazione inizia entro la durata (grigio)
  //  free    = libero per tutta la durata x+ (verde)
  type NmStato = "busy" | "partial" | "free";
  function nmStatoTavoli(): Map<string, NmStato> {
    const m = new Map<string, NmStato>();
    const selIso = campo("m-date").dataset.iso ?? "";
    const dati = nmReseDel(selIso);
    if (!dati || !nmHeure) return m; // senza orario: nessuna info (neutro)
    const T = minutiDa(nmHeure);
    const holdNew = holdDi(nmServKey || null);
    const perTav = new Map<string, { ini: number; fin: number }[]>();
    for (const rr of dati.rese) {
      if (nmEditId && rr.id === nmEditId) continue;
      if (!Array.isArray(rr.tables)) continue;
      const ini = minutiDa(rr.heure);
      const fin = ini + holdR(rr);
      for (const idT of rr.tables) {
        const k = String(idT);
        if (!perTav.has(k)) perTav.set(k, []);
        perTav.get(k)!.push({ ini, fin });
      }
    }
    for (const t of piano.tavoli) {
      const res = perTav.get(t.id) ?? [];
      if (res.some((r) => r.ini <= T && r.fin > T)) { m.set(t.id, "busy"); continue; }
      if (res.some((r) => r.ini > T && r.ini < T + holdNew)) { m.set(t.id, "partial"); continue; }
      m.set(t.id, "free");
    }
    return m;
  }
  function nmRenderTavoliManuali() {
    const el = document.getElementById("nm-tables") as HTMLElement | null;
    if (!el) return;
    // Solo sezioni ANCORA esistenti (evita zone orfane rinominate) + filtro sezione scelta
    const sezioni = new Set(resa.cfg.zones ?? []);
    const filtra = sezioni.size > 0;
    const zoneOk = (z: string) => (nmZone ? z === nmZone : (!filtra || sezioni.has(z)));
    const visibili = piano.tavoli.filter((t) => zoneOk(t.zone));
    // Con "Cambia" le opzioni si mostrano anche prima dell'orario; verde/grigio/occupato
    // si aggiornano quando l'orario viene scelto.
    if (!visibili.length || !nmHeure) { el.style.display = "none"; return; }

    const statoTav = nmStatoTavoli();
    const hasInfo = statoTav.size > 0; // orario scelto
    const statoDi = (ids: string[]): "busy" | "partial" | "free" | "neutro" => {
      if (!hasInfo) return "free"; // senza orario: liberi (verde) di default
      const st = ids.map((id) => statoTav.get(id) ?? "free");
      return st.includes("busy") ? "busy" : st.includes("partial") ? "partial" : "free";
    };
    // deseleziona se contiene un tavolo occupato
    if ([...nmTavSel].some((id) => statoTav.get(id) === "busy")) nmTavSel = new Set();
    const selKey = nmKeyIds([...nmTavSel]);

    // Opzioni: tavoli singoli + combinazioni contigue (da piano.legami)
    type Opz = { zone: string; ids: string[]; nomi: string; posti: number; stato: string };
    const opzioni: Opz[] = [];
    const visti = new Set<string>();
    const aggiungi = (z: string, ids: string[]) => {
      const k = z + "#" + nmKeyIds(ids);
      if (visti.has(k)) return; visti.add(k);
      const posti = ids.reduce((t, id) => t + (piano.tavoli.find((x) => x.id === id)?.seats ?? 0), 0);
      const nomi = ids.map((id) => esc(piano.tavoli.find((x) => x.id === id)?.name ?? "")).join("+");
      opzioni.push({ zone: z, ids, nomi, posti, stato: statoDi(ids) });
    };
    for (const t of visibili) aggiungi(t.zone, [t.id]);
    for (const z of new Set(visibili.map((t) => t.zone))) {
      for (const g of piano.legami[z] ?? []) {
        const fila = g.filter((id) => visibili.some((t) => t.id === id));
        for (let da = 0; da < fila.length; da++)
          for (let a = da + 1; a < fila.length; a++) aggiungi(z, fila.slice(da, a + 1));
      }
    }
    opzioni.sort((x, y) => x.posti - y.posti || x.ids.length - y.ids.length);

    // (23/11/2026, Enzo) Con un tavolo GIA' SCELTO si vede solo quello,
    // con «Cambia» accanto. «Cambia» apre l'elenco: SOLO tavoli e
    // combinazioni da persone-2 a persone+2 posti, e basta — niente «+N»
    // per vedere tutto (per 15 persone quelli da 2, 4, 8 o 10 posti non
    // servono a niente). Scelto un tavolo, l'elenco si richiude.
    if (selKey && !nmTavApri) {
      const nomiSel = [...nmTavSel].map((id) => esc(piano.tavoli.find((x) => x.id === id)?.name ?? "")).join(" + ");
      const zSel = piano.tavoli.find((x) => nmTavSel.has(x.id))?.zone ?? "";
      const postiSel = [...nmTavSel].reduce((t, id) => t + (piano.tavoli.find((x) => x.id === id)?.seats ?? 0), 0);
      el.classList.remove("nm-tables-man");
      el.innerHTML = `${tr("res.tablesLabel")} <b>${nomiSel}</b> \u00b7 ${postiSel}${zSel ? ` \u00b7 ${esc(zSel)}` : ""}<button type="button" class="nm-cambia nm-cambia-man">${tr("res.change")}</button>`;
      el.style.display = "";
      return;
    }
    const MIN_POSTI = Math.max(1, nmPers - 2);
    const MAX_POSTI = nmPers + 2;
    const mostrate = opzioni
      .filter((o) => (o.posti >= MIN_POSTI && o.posti <= MAX_POSTI) || nmKeyIds(o.ids) === selKey)
      // la scelta fatta sempre per prima (e la sua sezione in testa)
      .sort((x, y) => Number(nmKeyIds(y.ids) === selKey) - Number(nmKeyIds(x.ids) === selKey));

    const perZona = new Map<string, Opz[]>();
    for (const o of mostrate) { if (!perZona.has(o.zone)) perZona.set(o.zone, []); perZona.get(o.zone)!.push(o); }

    let html = `<span class="nm-tv-lab">${tr("res.tablesLabel")}</span>`;
    if (!mostrate.length) {
      html += `<span class="nm-tv-nessuna">${tr("res.tablesNone").replace("{n}", String(nmPers)).replace("{a}", String(MIN_POSTI)).replace("{b}", String(MAX_POSTI))}</span>`;
    }
    const multiZ = perZona.size > 1;
    for (const [z, lista] of perZona) {
      if (multiZ) html += `<span class="nm-tv-z">${esc(z)}</span>`;
      html += lista
        .map((o) => {
          const on = nmKeyIds(o.ids) === selKey;
          const busy = o.stato === "busy";
          const cls = on ? " is-on" : busy ? " is-busy" : o.stato === "free" ? " is-free" : "";
          return `<button type="button" class="nm-tv${cls}" data-ids="${o.ids.join(",")}"${busy ? ` disabled title="${tr("res.tableTaken")}"` : ""}>${o.nomi} · ${o.posti}${busy ? " ✕" : ""}</button>`;
        })
        .join("");
    }
    if (piano.auto && nmOverride) html += `<button type="button" class="nm-tv-auto">↺ ${tr("res.autoAssign")}</button>`;
    el.classList.add("nm-tables-man");
    el.innerHTML = html;
    el.style.display = "";
  }
  (document.getElementById("nm-tables") as HTMLElement).addEventListener("click", (e) => {
    const tgt = e.target as HTMLElement;
    // «Cambia» sul tavolo scelto a mano: si apre l'elenco (persone ±2)
    if (tgt.closest(".nm-cambia-man")) {
      nmTavApri = true;
      nmRenderTavoliManuali();
      return;
    }
    // «Cambia» sulla proposta automatica: si passa a mano, elenco aperto
    if (tgt.closest(".nm-cambia")) {
      nmOverride = true;
      nmTavSel = new Set(nmTavProposti);
      nmTavApri = true;
      nmRenderTavoliManuali();
      return;
    }
    if (tgt.closest(".nm-tv-auto")) {
      nmOverride = false;
      nmTavSel = new Set();
      void nmAggiornaTavoli();
      return;
    }
    const b = tgt.closest(".nm-tv[data-ids]") as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    const ids = (b.dataset.ids ?? "").split(",").filter(Boolean);
    // Selezione a opzione (tavolo o combinazione): click sull'opzione già scelta = deseleziona.
    // Scelto un tavolo l'elenco si richiude (resta il tavolo + «Cambia»).
    nmTavSel = nmKeyIds(ids) === nmKeyIds([...nmTavSel]) ? new Set() : new Set(ids);
    nmTavApri = nmTavSel.size === 0;
    nmRenderTavoliManuali();
  });

  function nmRenderPers() {
    const box = document.getElementById("nm-pers") as HTMLDivElement;
    // mobile: fino a 5 (6+); tablet verticale (es. iPad mini 768): fino a 6 (7+); desktop: fino a 8 (9+)
    const soglia = window.innerWidth <= 640 ? 5 : window.innerWidth <= 834 ? 6 : 8;
    let html = "";
    for (let n = 1; n <= soglia; n++) {
      html += `<button type="button" class="nm-p${nmPers === n ? " is-on" : ""}" data-n="${n}">${n}</button>`;
    }
    // Oltre 8: bottone "−", input numero, bottone "+"
    html +=
      `<span class="nm-step${nmPers > soglia ? " is-on" : ""}">` +
      `<button type="button" class="nm-p-meno" id="nm-p-meno" aria-label="${tr("res.removePerson")}">−</button>` +
      `<input type="number" min="1" max="100" class="nm-p nm-p-libre" id="nm-p-libre" placeholder="${soglia + 1}+" value="${nmPers > soglia ? nmPers : ""}" />` +
      `<button type="button" class="nm-p-piu" id="nm-p-piu" aria-label="${tr("res.addPerson")}">+</button>` +
      `</span>`;
    box.innerHTML = html;
    (document.getElementById("nm-p-libre") as HTMLInputElement).addEventListener("input", (e) => {
      const n = Math.floor(Number((e.target as HTMLInputElement).value));
      if (Number.isFinite(n) && n >= 1) {
        nmPers = Math.min(n, 100);
        box.querySelectorAll(".nm-p[data-n]").forEach((el) => el.classList.remove("is-on"));
        (e.target as HTMLInputElement).closest(".nm-step")?.classList.add("is-on");
        nmRenderOre();
      }
    });
    (document.getElementById("nm-p-piu") as HTMLButtonElement).addEventListener("click", () => {
      nmPers = Math.min(nmPers >= soglia + 1 ? nmPers + 1 : soglia + 1, 100);
      nmRenderPers();
      nmRenderOre();
    });
    (document.getElementById("nm-p-meno") as HTMLButtonElement).addEventListener("click", () => {
      if (nmPers > 1) nmPers -= 1;
      nmRenderPers();
      nmRenderOre();
    });
  }
  // Ricalcolo la soglia persone (5 su mobile, 8 su desktop) al cambio breakpoint
  let _persMobile = window.innerWidth <= 640;
  window.addEventListener("resize", () => {
    const m = window.innerWidth <= 640;
    if (m !== _persMobile) { _persMobile = m; nmRenderPers(); }
  });

  function nmRenderZone() {
    const zone = resa.cfg.zones ?? [];
    const lab = document.getElementById("nm-zone-lab") as HTMLElement;
    const box = document.getElementById("nm-zones") as HTMLDivElement;
    if (!zone.length) {
      lab.style.display = "none";
      box.style.display = "none";
      return;
    }
    lab.style.display = "";
    box.style.display = "";
    box.innerHTML =
      `<button type="button" class="nm-zone${nmZone === "" ? " is-on" : ""}" data-z="">${tr("res.any")}</button>` +
      zone
        .map((z) => `<button type="button" class="nm-zone${nmZone === z ? " is-on" : ""}" data-z="${esc(z)}">${esc(z)}</button>`)
        .join("");
  }

  function apriModale(r?: Resa, giorno?: string) {
    nmEditId = r?.id ?? null;
    // Pre-scalda i dati di domani (chiusure/occupazione già pronti al click su "Demain")
    setTimeout(() => nmReseDel(isoPiuGiorni(isoOggi(), 1)), 0);
    // Il tipo si può cambiare solo per le prenotazioni gestite a mano
    nmSrcEditable = !r || !r.source || r.source === "walkin" || r.source === "phone";
    (document.getElementById("nm-type-lab") as HTMLElement).hidden = !nmSrcEditable;
    (document.getElementById("nm-type-row") as HTMLElement).hidden = !nmSrcEditable;
    dp.dimentica();
    nmHeure = r ? r.heure.slice(0, 5) : "";
    nmServIdx = 0;
    nmServPref = r?.service_key ?? "";
    nmEspanso = false;
    nmPers = r?.people ?? 2;
    nmTavSel = new Set((r?.tables ?? []).map(String));
    nmTavApri = false;
    nmOverride = piano.auto && Array.isArray(r?.tables) && (r?.tables?.length ?? 0) > 0;
    nmTipo = r?.source === "phone" ? "phone" : "walkin";
    nmRenderTipo();
    nmChaise = r?.high_chair ?? false;
    nmCalme = r?.quiet ?? false;
    nmBiz = r?.business ?? false;
    nmAnniv = r?.birthday ?? false;
    nmEvent = r?.special_event ?? false;
    (document.getElementById("m-societe") as HTMLInputElement).value = r?.company ?? "";
    nmRenderOpts();
    nmZone = r?.zone ?? "";
    campo("m-fname").value = r?.first_name ?? "";
    campo("m-lname").value = r?.last_name ?? "";
    campo("m-tel").value = "";
    mPrefix.value = PREFISSO_DEFAULT;
    if (r?.phone) {
      const sep = separaPrefisso(r.phone);
      if (sep) {
        mPrefix.value = sep.dial;
        campo("m-tel").value = sep.resto;
      } else {
        campo("m-tel").value = r.phone;
      }
    }
    campo("m-email").value = r?.email ?? "";
    mLangSet(LINGUE_WIDGET.some((l) => l.code === r?.lang) ? (r?.lang as string) : mLangDefault);
    (document.getElementById("m-notes") as HTMLTextAreaElement).value = r?.notes ?? "";
    mMsg.textContent = "";
    (document.getElementById("m-title") as HTMLElement).textContent = r
      ? tr("res.editReservation")
      : tr("res.newReservation");
    mSave.textContent = r ? tr("common.save") : tr("common.add");
    nmSetData(r?.date ?? giorno ?? isoOggi());
    nmRenderPers();
    nmRenderZone();
    mostraModale(mOverlay);
    taHide();
  }
  function chiudiModale() {
    dp.chiudi();
    mOverlay.hidden = true;
    taHide();
  }
  // Sfondo, ×, «Annulla» ed Esc. Esc chiude prima quello che sta sopra:
  // il calendario o i suggerimenti dei clienti.
  collegaChiusura(mOverlay, chiudiModale, () => dp.aperto() || nmTa.style.display !== "none");
  (document.getElementById("m-cancel") as HTMLButtonElement).addEventListener("click", chiudiModale);

  (document.getElementById("nm-auj") as HTMLButtonElement).addEventListener("click", () => {
    nmSetData(isoOggi());
    dp.chiudi();
  });
  (document.getElementById("nm-dem") as HTMLButtonElement).addEventListener("click", () => {
    nmSetData(isoPiuGiorni(isoOggi(), 1));
    dp.chiudi();
  });

  // I dati di un giorno: prenotazioni attive e chiusure. Arrivano dopo? Gli
  // orari si ridisegnano (`ridisegna`, sempre la stessa funzione).
  const ridisegna = () => { if (!mOverlay.hidden) nmRenderOre(); };
  function nmReseDel(iso: string) {
    const g = giornoResa(iso, ridisegna);
    return g && {
      rese: g.rese.filter((x) => x.status === "confirmed" || x.status === "seated"),
      zoneCh: g.chiusureZone, svCh: g.chiusure, spOpen: g.speciale, spServ: g.serviziSpeciali,
    };
  }

  dp.collega(campo("m-date"));
  campo("m-date").addEventListener("change", () => nmSetData(campo("m-date").dataset.iso ?? isoOggi()));

  (document.getElementById("nm-stabs") as HTMLDivElement).addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest(".nm-pill") as HTMLElement | null;
    if (!t) return;
    nmServIdx = Number(t.dataset.i);
    nmHeure = "";
    nmEspanso = false;
    nmRenderOre();
  });
  (document.getElementById("nm-slots") as HTMLDivElement).addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest(".nm-more")) {
      nmEspanso = !nmEspanso;
      nmRenderOre();
      return;
    }
    const t = (e.target as HTMLElement).closest(".nm-slot") as HTMLElement | null;
    if (!t) return;
    nmHeure = t.dataset.h ?? "";
    nmRenderOre();
  });
  (document.getElementById("nm-pers") as HTMLDivElement).addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest(".nm-p[data-n]") as HTMLElement | null;
    if (!t) return;
    nmPers = Number(t.dataset.n);
    nmRenderPers();
    nmRenderOre();
  });
  (document.getElementById("nm-zones") as HTMLDivElement).addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest(".nm-zone") as HTMLElement | null;
    if (!t) return;
    nmZone = t.dataset.z ?? "";
    nmRenderZone();
    nmRenderOre(); // il pieno dipende anche dalla section scelta
  });

  mSave.addEventListener("click", async () => {
    mMsg.textContent = "";
    if (!nmHeure) {
      mMsg.textContent = tr("res.chooseHour");
      return;
    }
    // Basta il nome: il cognome e' facoltativo (23/11/2026). Una vecchia
    // prenotazione col solo cognome resta valida, la regola del server e' la stessa.
    if (!campo("m-fname").value.trim() && !campo("m-lname").value.trim()) {
      mMsg.textContent = tr("res.nameRequired");
      campo("m-fname").focus();
      return;
    }
    if (nmTipo === "phone" && !campo("m-tel").value.trim()) {
      mMsg.textContent = tr("res.phoneRequired");
      campo("m-tel").focus();
      return;
    }
    mSave.disabled = true;
    try {
      const corpo: Record<string, unknown> = {
        date: campo("m-date").dataset.iso ?? "",
        heure: nmHeure,
        service_key: nmServKey,
        people: nmPers,
        zone: nmZone,
        first_name: campo("m-fname").value.trim(),
        last_name: campo("m-lname").value.trim(),
        phone: (() => {
          const grezzo = campo("m-tel").value.trim();
          if (!grezzo) return "";
          return grezzo.startsWith("+") ? grezzo : `${mPrefix.value} ${grezzo.replace(/^0/, "")}`;
        })(),
        email: campo("m-email").value,
        lang: mLangGet(),
        notes: (document.getElementById("m-notes") as HTMLTextAreaElement).value,
        high_chair: nmChaise,
        quiet: nmCalme,
        business: nmBiz,
        company: nmBiz ? (document.getElementById("m-societe") as HTMLInputElement).value.trim() : "",
        birthday: nmAnniv,
        special_event: nmEvent,
      };
      if (nmSrcEditable) corpo.source = nmTipo === "phone" ? "phone" : "walkin";
      if (piano.acceso && (!piano.auto || nmOverride)) corpo.tables = [...nmTavSel];
      if (nmEditId) corpo.id = nmEditId;
      const res = await fetch("/api/admin/reservations", {
        method: nmEditId ? "PATCH" : "POST",
        headers: await authFresh(),
        body: JSON.stringify(corpo),
      });
      const j = await res.json();
      if (!res.ok) {
        mMsg.textContent = j.error ?? tr("res.saveError");
        return;
      }
      chiudiModale();
      avvisa(nmEditId ? tr("res.resaModified") : tr("res.resaSaved"));
      await prenotazioniCambiate();
    } catch {
      mMsg.textContent = tr("common.netErr");
    } finally {
      mSave.disabled = false;
    }
  });
  return apriModale;
}
