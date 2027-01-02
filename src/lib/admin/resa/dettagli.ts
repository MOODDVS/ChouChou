/**
 * IL MODALE «PRENOTAZIONE» (i dettagli), 1/1/2027, roadmap M12.
 *
 *     <ModaliPrenotazione lang={lang} />     nel markup della pagina
 *     apriPrenotazione(prenotazione);        nello script
 *
 * Chi e', quando, dove, il cronometro del tavolo, il prolungamento, il conto
 * e lo storico del cliente. Il guscio e'
 * `components/admin/modali/ModaleDettagliPrenotazione.astro`.
 */
import { esc } from "../../esc";
import { iconaDiResa } from "../../sorgenteRegole";
import { authFresh } from "../auth";
import { collegaChiusura, mostraModale } from "../modale";
import { minutiDa } from "../resaStato";
import { avvisa } from "../toast";
import { correggiPrenotazione, prenotazioniCambiate } from "./azioni";
import {
  caricaGiorno, dataFr, etichettaTavoli, giornoResa, hhmm, holdR, minutiOra,
  preparaPrenotazioni, resa, sezioneTavoli, STATI_MENU, ritardoDi, statoPastiglia, statoVisuale, tr,
} from "./dati";
import { ICO_DT_CAL, ICO_DT_ORA, ICO_DT_PERS, ICO_DT_TAV, ICO_DT_ZONE, ICO_MAIL, ICO_SRC, ICO_TEL, titoloSorgente } from "./icone";
import type { Resa } from "./tipi";

let apri: ((r: Resa) => void) | null = null;

export async function apriPrenotazione(r: Resa): Promise<void> {
  await preparaPrenotazioni();
  (apri ??= avvia())(r);
}

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): (r: Resa) => void {
  // ---- Modale dettagli (click sulla card) con timer live ----
  const dtOverlay = document.getElementById("dt-overlay") as HTMLDivElement;
  let dtTimerInt = 0;
  let dtR: Resa | null = null; // la prenotazione mostrata
  let dtId = ""; // ...e il suo id (per scartare risposte in ritardo)
  function chiudiDettagli() {
    dtOverlay.hidden = true;
    if (dtTimerInt) {
      clearInterval(dtTimerInt);
      dtTimerInt = 0;
    }
  }
  const hhmmDa = (min: number): string => hhmm(min % (24 * 60));
  function apriDettagli(r: Resa) {
    dtR = r;
    dtId = r.id;
    (document.getElementById("dt-title") as HTMLElement).textContent =
      `${r.first_name} ${r.last_name}`.trim() || tr("res.reservation");

    // Badge di stato (stessi colori del menu stati; confirmed passata l'ora = En cours)
    const stKey = statoVisuale(r);
    const sm = statoPastiglia(r);
    const st = STATI_MENU.find((x) => x.st === stKey) ?? STATI_MENU.find((x) => x.st === r.status);
    // Il canale di prenotazione (walk-in / telefono / sito) sta a sinistra
    // della pillola dello stato, come sola icona bianca: la parola era
    // rumore, l'icona la stessa che gia' sta sulle card. Il nome resta
    // nel `title`, per chi non la riconosce al volo.
    const srcIco = r.source ? (ICO_SRC[iconaDiResa(r)] ?? "") : "";
    const srcHtml = srcIco
      ? `<span class="dt-src" title="${titoloSorgente(r)}">${srcIco}</span>`
      : "";
    const stHtml =
      srcHtml + (sm === "ritardo"
        ? `<span class="dt-badge is-ritardo">${tr("res.late").replace("{n}", String(ritardoDi(r)))}</span>`
        : sm === "assente"
          ? `<span class="dt-badge" style="background:var(--c-accent)">${tr("res.noshowQ")}</span>`
          : st ? `<span class="dt-badge" style="background:${st.colore}">${st.label}</span>` : "");
    // ⚠️ La stessa regola della pastiglia (`statoVisuale`), non una
    // terza copia: qui diceva «non in corso» per un cliente arrivato in
    // anticipo che la pastiglia accanto dava gia' «En cours».
    const enCours = stKey === "seated";

    // Riga di testa, su due livelli: sopra QUANDO e per QUANTI, sotto
    // DOVE. Il servizio non c'e': lo dice gia' l'ora, e ripeterlo rubava
    // la riga ai tavoli, che sono l'informazione che mancava davvero.
    type VoceMeta = [string, string, string];
    const metaQuando: VoceMeta[] = [
      [ICO_DT_CAL, dataFr(r.date), tr("home.date")],
      [ICO_DT_ORA, r.heure, tr("res.hour")],
      [ICO_DT_PERS, `${r.people} ${tr("res.pers")}`, tr("res.people")],
    ];
    // Tavolo prima, section dopo: stesso ordine delle card, dove il
    // tavolo sta in grande e la section piccola sotto.
    const metaDove: VoceMeta[] = [
      [ICO_DT_TAV, etichettaTavoli(r), tr("res.tables")],
      [ICO_DT_ZONE, sezioneTavoli(r), tr("res.section")],
    ];
    const metaRiga = (voci: VoceMeta[]): string => {
      const piene = voci.filter(([, v]) => v);
      if (!piene.length) return "";
      return `<div class="dt-mrow">${piene
        .map(([ico, v, ttl]) => `<span class="dt-m" title="${esc(ttl)}">${ico}<span>${esc(v)}</span></span>`)
        .join("")}</div>`;
    };
    (document.getElementById("dt-meta") as HTMLElement).innerHTML =
      metaRiga(metaQuando) + metaRiga(metaDove);
    const contattiDt: string[] = [];
    if (r.phone)
      contattiDt.push(`<span class="r-c">${ICO_TEL}<a href="tel:${esc(r.phone).replace(/\s/g, "")}">${esc(r.phone)}</a></span>`);
    if (r.email)
      contattiDt.push(`<span class="r-c">${ICO_MAIL}<a href="mailto:${esc(r.email)}">${esc(r.email)}</a></span>`);
    (document.getElementById("dt-contacts") as HTMLElement).innerHTML = contattiDt.join("");
    const opz: string[] = [];
    if (r.high_chair) opz.push(tr("res.optHighchair"));
    if (r.quiet) opz.push(tr("res.optQuiet"));
    if (r.business) opz.push(tr("res.optBusiness") + (r.company ? ` (${r.company})` : ""));
    if (r.birthday) opz.push(tr("res.optBirthday"));
    if (r.special_event) opz.push(tr("res.optEvent"));
    (document.getElementById("dt-opts") as HTMLElement).innerHTML = opz
      .map((o) => `<span class="tag">${esc(o)}</span>`)
      .join("");

    (document.getElementById("dt-note") as HTMLElement).innerHTML = r.notes
      ? `<svg class="r-note-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" /></svg><span>${esc(r.notes)}</span>`
      : "";

    // Timer live (solo En cours). Ancore in ms calcolate UNA volta partendo
    // dal fuso del ristorante; poi il tick usa solo differenze Date.now().
    if (dtTimerInt) {
      clearInterval(dtTimerInt);
      dtTimerInt = 0;
    }
    // Il riquadro resta sempre: dentro ci stanno le informazioni della
    // prenotazione. A comparire e sparire e' solo la parte cronometro.
    const timerBox = document.getElementById("dt-tblock") as HTMLDivElement;
    // Fase 3: reset della conferma estensione a ogni apertura del modale
    {
      const eb = document.getElementById("dt-ext-btns") as HTMLElement | null;
      const ec = document.getElementById("dt-ext-confirm") as HTMLElement | null;
      if (eb) eb.hidden = false;
      if (ec) ec.hidden = true;
    }
    if (enCours) {
      const hold = holdR(r);
      const inizioMin = minutiDa(r.heure);
      const arrivoMs = r.status === "seated" && r.seated_at ? Date.parse(r.seated_at) : NaN;
      const startMs = Number.isFinite(arrivoMs)
        ? arrivoMs
        : Date.now() - Math.max(0, minutiOra() - inizioMin) * 60000;
      const fineMs = Date.now() + (inizioMin + hold - minutiOra()) * 60000;
      (document.getElementById("dt-fin") as HTMLElement).textContent =
        `${tr("res.endExpected")} ${hhmmDa(inizioMin + hold)} · ${tr("res.duration")} ${hold} min`;
      const labEc = document.getElementById("dt-tlab") as HTMLElement;
      labEc.hidden = false;
      labEc.textContent = tr("res.seatedSince");
      (document.getElementById("dt-spend") as HTMLElement).hidden = true;
      (document.getElementById("dt-clock") as HTMLElement).hidden = false;
      (document.getElementById("dt-track") as HTMLElement).hidden = false;
      const clockEl = document.getElementById("dt-clock") as HTMLElement;
      const fillEl = document.getElementById("dt-fill") as HTMLElement;
      const tick = () => {
        const sec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const ss = sec % 60;
        clockEl.textContent =
          (h > 0 ? `${h}:${String(m).padStart(2, "0")}` : String(m)) + `:${String(ss).padStart(2, "0")}`;
        const pct = Math.max(0, Math.min(100, ((Date.now() - startMs) / Math.max(60000, fineMs - startMs)) * 100));
        fillEl.style.width = `${pct.toFixed(2)}%`;
      };
      tick();
      dtTimerInt = window.setInterval(tick, 1000);
      timerBox.hidden = false;
    // ⚠️ `stKey` e' lo stato MOSTRATO (`statoVisuale`): a finestra passata
    // vale gia' «done», ed e' lo stesso conto della pastiglia. Qui c'era
    // un `finestraPassata` calcolato a parte — la terza copia della
    // stessa regola nella stessa pagina.
    } else if (stKey === "done") {
      // Fini: stesso blocco, durata REGISTRATA (table_minutes) al posto del live
      const lab = document.getElementById("dt-tlab") as HTMLElement;
      const clockEl = document.getElementById("dt-clock") as HTMLElement;
      const trackEl = document.getElementById("dt-track") as HTMLElement;
      (document.getElementById("dt-fin") as HTMLElement).textContent = "";
      const tm =
        r.table_minutes != null && r.table_minutes > 0
          ? Math.round(r.table_minutes)
          : holdR(r); // finestra passata (non ancora chiusa) o dato vecchio: durée nominale
      lab.hidden = false;
      lab.textContent = tr("res.tableTime");
      clockEl.hidden = false;
      clockEl.textContent = tm < 90 ? `${tm} min` : `${Math.floor(tm / 60)} h ${String(tm % 60).padStart(2, "0")}`;
      trackEl.hidden = false;
      (document.getElementById("dt-fill") as HTMLElement).style.width = "100%";
      (document.getElementById("dt-spend") as HTMLElement).hidden = !(r.status === "done");
      (document.getElementById("dt-spend-in") as HTMLInputElement).value =
        r.spent_cents != null ? `${(r.spent_cents / 100).toFixed(2).replace(".", ",")} €` : "";
      timerBox.hidden = false;
    } else if (r.status === "confirmed") {
      // Confirmée non ancora iniziata: stesso blocco, timer fermo a zero
      const lab = document.getElementById("dt-tlab") as HTMLElement;
      lab.hidden = false;
      lab.textContent = tr("res.seatedSince");
      const clockEl = document.getElementById("dt-clock") as HTMLElement;
      clockEl.hidden = false;
      clockEl.textContent = "0:00";
      (document.getElementById("dt-track") as HTMLElement).hidden = false;
      (document.getElementById("dt-fill") as HTMLElement).style.width = "0%";
      const holdC = holdR(r);
      (document.getElementById("dt-fin") as HTMLElement).textContent =
        `${tr("res.endExpected")} ${hhmmDa(minutiDa(r.heure) + holdC)} · ${tr("res.duration")} ${holdC} min`;
      (document.getElementById("dt-spend") as HTMLElement).hidden = true;
      timerBox.hidden = false;
    } else {
      timerBox.hidden = true;
    }
    (document.getElementById("dt-tstatus") as HTMLElement).innerHTML = stHtml;

    // Statistiche cliente (async, arrivano dopo l'apertura)
    const statsBox = document.getElementById("dt-stats") as HTMLDivElement;
    statsBox.innerHTML = "";
    if (r.email || r.phone) {
      const qs = new URLSearchParams({ client_stats: "1" });
      if (r.email) qs.set("client_email", r.email);
      if (r.phone) qs.set("client_phone", r.phone);
      const mioId = r.id;
      authFresh()
        .then((headers) => fetch(`/api/admin/reservations?${qs.toString()}`, { headers }))
        .then(async (res) => {
          if (!res.ok || dtId !== mioId) return;
          const j = (await res.json()) as {
            total: number; visites: number; noshows: number; cancelled: number;
            avg_people: number | null; avg_lead_min: number | null;
            avg_table_min: number | null; avg_spent_cents: number | null;
          };
          if (j.total <= 1 && j.visites <= 1 && !j.noshows && !j.cancelled) {
            (document.getElementById("dt-title") as HTMLElement).insertAdjacentHTML(
              "beforeend",
              `<span class="dt-new">${tr("res.new")}</span>`
            );
          }
          const fmtMin = (m: number): string =>
            m < 90 ? `${Math.max(1, Math.round(m))} min` : `${Math.floor(m / 60)} h ${String(Math.round(m) % 60).padStart(2, "0")}`;
          const righeSt: string[] = [];
          const rigaSt = (k: string, v: string) =>
            righeSt.push(`<div class="dt-row"><span class="k">${k}</span><span class="v">${v}</span></div>`);
          rigaSt(tr("nav.reservations"), `<b>${j.total}</b>`);
          rigaSt(tr("res.cancellations"), `<b>${j.cancelled}</b>`);
          rigaSt(tr("res.stNoshow"), j.noshows > 0 ? `<b style="color:#ff8a8f">${j.noshows}</b>` : `<b>0</b>`);
          if (j.avg_table_min != null) rigaSt(tr("res.tableTimeAvg"), `<b>~${fmtMin(j.avg_table_min)}</b>`);
          if (j.avg_people != null) {
            const m = Math.round(j.avg_people * 10) / 10;
            rigaSt(tr("res.peopleAvg"), `<b>${String(m).replace(".", ",")}</b>`);
          }
          if (j.avg_lead_min != null) {
            const min = j.avg_lead_min;
            const lbl =
              min < 90
                ? `${Math.max(1, Math.round(min))} min`
                : min < 2880
                  ? `${Math.round(min / 60)} h`
                  : `${Math.round(min / 1440)} j`;
            rigaSt(tr("res.bookInAdvance"), `<b>~${lbl}</b>`);
          }
          if (j.avg_spent_cents != null) {
            const eur = (j.avg_spent_cents / 100).toFixed(j.avg_spent_cents % 100 ? 2 : 0).replace(".", ",");
            rigaSt(tr("res.spendAvg"), `<b>~${eur} €</b>`);
          }
          if (dtId === mioId) statsBox.innerHTML = righeSt.join("");
        })
        .catch(() => { /* niente stats: il modale resta utilizzabile */ });
    }

    mostraModale(dtOverlay);
  }
  (document.getElementById("dt-spend-save") as HTMLButtonElement).addEventListener("click", async () => {
    const r = dtR;
    if (!r) return;
    const grezzo = (document.getElementById("dt-spend-in") as HTMLInputElement).value
      .trim()
      .replace(/[€\s]/g, "")
      .replace(",", ".");
    let cents: number | null = null;
    if (grezzo !== "") {
      const n = Number(grezzo);
      if (!Number.isFinite(n) || n < 0 || n > 100000) {
        avvisa(tr("res.invalidAmount"), { errore: true });
        return;
      }
      cents = Math.round(n * 100);
    }
    try {
      await correggiPrenotazione({ id: r.id, spent_cents: cents });
      r.spent_cents = cents;
      avvisa(tr("res.billSaved"));
      void prenotazioniCambiate();
    } catch {
      avvisa(tr("common.saveErr"), { errore: true });
    }
  });
  // Fase 3 — conflitto d'estensione. Con tavoli assegnati: collisione sullo
  // STESSO tavolo con una prenotazione che inizia dentro i minuti aggiunti.
  // Senza tavoli: i coperti della sala (r.zone, o capienza totale se
  // "Indifférent") superano la capienza in un momento della finestra
  // aggiunta. Ritorna null o un messaggio già tradotto.
  // ⚠️ Le altre prenotazioni sono quelle del SUO giorno, non del giorno
  // mostrato dalla pagina: dalla vista Settimana erano due giorni diversi.
  function conflittoEstensione(r: Resa, addMin: number): string | null {
    const ini = minutiDa(r.heure);
    if (ini < 0 || addMin <= 0) return null;
    const endCur = ini + holdR(r);
    const endNew = endCur + addMin;
    const attive = (giornoResa(r.date)?.rese ?? []).filter((x) => x.id !== r.id && (x.status === "confirmed" || x.status === "seated"));
    // MODO TAVOLI
    if (Array.isArray(r.tables) && r.tables.length) {
      const miei = new Set(r.tables.map(String));
      let hit: { min: number; rr: Resa } | null = null;
      for (const rr of attive) {
        if (!Array.isArray(rr.tables) || !rr.tables.length) continue;
        if (!rr.tables.some((tid) => miei.has(String(tid)))) continue;
        const iniRr = minutiDa(rr.heure);
        if (iniRr < 0 || iniRr < endCur || iniRr >= endNew) continue;
        if (!hit || iniRr < hit.min) hit = { min: iniRr, rr };
      }
      if (hit) {
        const nom = `${hit.rr.first_name} ${hit.rr.last_name}`.trim() || tr("res.reservation");
        return `\u26a0 ${tr("res.extConflictTable")} ${nom} ${tr("home.at")} ${hit.rr.heure} \u2014 ${tr("res.extConflictTableSuf")}.`;
      }
      return null;
    }
    // MODO CAPIENZA (nessun tavolo)
    const zona = (r.zone ?? "").trim();
    const cap = zona ? (resa.cfg.zone_seats?.[zona] ?? 0) : (resa.cfg.capacity ?? 0);
    if (cap <= 0) return null; // capienza non configurata: niente controllo
    const inZona = (rr: Resa) => (zona ? (rr.zone ?? "").trim() === zona : true);
    const momenti = [endCur];
    for (const rr of attive) {
      if (!inZona(rr)) continue;
      const iniRr = minutiDa(rr.heure);
      if (iniRr > endCur && iniRr < endNew) momenti.push(iniRr);
    }
    let worst: { tot: number } | null = null;
    for (const t of momenti) {
      let occ = 0;
      for (const rr of attive) {
        if (!inZona(rr)) continue;
        const iniRr = minutiDa(rr.heure);
        if (iniRr < 0) continue;
        if (iniRr <= t && iniRr + holdR(rr) > t) occ += rr.people;
      }
      const tot = occ + r.people;
      if (occ > 0 && tot > cap && (!worst || tot > worst.tot)) worst = { tot };
    }
    if (worst) return `\u26a0 ${tr("res.extConflictCap")}${zona ? " " + zona : ""} (${worst.tot}/${cap}).`;
    return null;
  }

  async function applicaEstensione(r: Resa, min: number) {
    const bottoni = document.querySelectorAll<HTMLButtonElement>("#dt-extend button");
    bottoni.forEach((x) => (x.disabled = true));
    try {
      await correggiPrenotazione({ id: r.id, extra_add: min });
      avvisa(tr("res.extended"));
      await prenotazioniCambiate();
      await caricaGiorno(r.date);
      const nuova = giornoResa(r.date)?.rese.find((x) => x.id === r.id);
      if (nuova && dtId === r.id && !dtOverlay.hidden) apriDettagli(nuova);
    } catch {
      avvisa(tr("us.editErr"), { errore: true });
    } finally {
      bottoni.forEach((x) => (x.disabled = false));
    }
  }

  function chiudiConfermaEst() {
    const cf = document.getElementById("dt-ext-confirm") as HTMLElement | null;
    const bt = document.getElementById("dt-ext-btns") as HTMLElement | null;
    if (cf) cf.hidden = true;
    if (bt) bt.hidden = false;
  }

  (document.getElementById("dt-ext-btns") as HTMLElement | null)?.addEventListener("click", async (e) => {
    const b = (e.target as HTMLElement).closest(".dt-ext") as HTMLElement | null;
    const r = dtR;
    if (!b || !r) return;
    const min = Number(b.dataset.ext) || 0;
    if (min <= 0) return;
    if (!giornoResa(r.date)) await caricaGiorno(r.date);
    const avviso = conflittoEstensione(r, min);
    if (avviso) {
      const warn = document.getElementById("dt-ext-warn") as HTMLElement | null;
      const go = document.getElementById("dt-ext-go") as HTMLElement | null;
      const bt = document.getElementById("dt-ext-btns") as HTMLElement | null;
      const cf = document.getElementById("dt-ext-confirm") as HTMLElement | null;
      if (warn) warn.textContent = avviso;
      if (go) go.dataset.min = String(min);
      if (bt) bt.hidden = true;
      if (cf) cf.hidden = false;
      return;
    }
    void applicaEstensione(r, min);
  });

  (document.getElementById("dt-ext-cancel") as HTMLElement | null)?.addEventListener("click", chiudiConfermaEst);
  (document.getElementById("dt-ext-go") as HTMLElement | null)?.addEventListener("click", () => {
    const go = document.getElementById("dt-ext-go") as HTMLElement | null;
    const min = Number(go?.dataset.min) || 0;
    const r = dtR;
    chiudiConfermaEst();
    if (r && min > 0) void applicaEstensione(r, min);
  });
  // Il timer va fermato: si passa da chiudiDettagli().
  collegaChiusura(dtOverlay, chiudiDettagli);
  return apriDettagli;
}
