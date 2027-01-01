/**
 * LA SCHEDA DI UN CLIENTE (1/1/2027, roadmap M12).
 *
 *     <ModaliCliente lang={lang} />     nel markup della pagina
 *     apriSchedaCliente(cliente);       nello script
 *
 * Contatti, newsletter e prenotazioni si'/no, cifre, storico. Il guscio e'
 * `components/admin/modali/ModaleSchedaCliente.astro`. Le cifre ricche, i
 * piatti preferiti e lo storico se li legge da se'.
 */
import { esc } from "../../esc";
import { authFresh } from "../auth";
import { collegaChiusura, mostraModale } from "../modale";
import { avvisa } from "../toast";
import { clientiCambiati, salvaCliente } from "./azioni";
import { eNuovo, euro, leggiPreferenze, tr, type Cliente } from "./dati";
import { ICO_MAIL, ICO_ORD, ICO_RESA, ICO_TEL } from "./icone";

let apri: ((c: Cliente) => Promise<void>) | null = null;

export function apriSchedaCliente(c: Cliente): void { void (apri ??= avvia())(c); }

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): (c: Cliente) => Promise<void> {
  const actOverlay = document.getElementById("ca-overlay") as HTMLDivElement;
  const actList = document.getElementById("ca-list") as HTMLDivElement;
  const actState = document.getElementById("ca-state") as HTMLDivElement;
  // Storico cliente diviso in due tab (prenotazioni / ordini) per non
  // avere una lista unica enorme. Dati caricati una volta, filtrati qui.
  type Att = { type: string; when: string; label: string; status: string; amount_cents: number | null };
  let giro = 0;
  let actAtti: Att[] = [];
  let actTab: "reservation" | "order" = "reservation";
  const actTabsEl = document.getElementById("ca-tabs") as HTMLDivElement;
  const actNResa = document.getElementById("ca-n-resa") as HTMLSpanElement;
  const actNOrd = document.getElementById("ca-n-ord") as HTMLSpanElement;
  let actKeyCorrente = "";
  let ordersHidden = false; // modulo Commandes spento, o non suo
  function renderAtti() {
    actTabsEl.querySelectorAll(".ca-tab").forEach((b) =>
      b.classList.toggle("is-on", (b as HTMLElement).dataset.tab === actTab)
    );
    const lista = actAtti.filter((a) => (actTab === "order" ? a.type === "order" : a.type === "reservation"));
    if (!lista.length) {
      actList.innerHTML = "";
      actState.hidden = false;
      actState.textContent = tr("cli.noActivity");
      return;
    }
    actState.hidden = true;
    actList.innerHTML = lista
      .map((a) => {
        const ico = a.type === "order" ? ICO_ORD : ICO_RESA;
        const stato =
          a.type === "reservation" && a.status !== "confirmed" && a.status !== "done"
            ? `<span class="ca-status ${a.status === "cancelled" ? "ko" : "ns"}">${STATO_ACT[a.status] ?? a.status}</span>`
            : "";
        const importo = a.amount_cents != null ? `<span class="ca-amount">${euro(a.amount_cents)}</span>` : "";
        return `<div class="ca-row">
              <span class="ca-ico">${ico}</span>
              <span class="ca-when">${dataOra(a.when)}</span>
              <span class="ca-label">${esc(a.label)}</span>
              ${importo}${stato}
            </div>`;
      })
      .join("");
  }
  actTabsEl.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest(".ca-tab") as HTMLElement | null;
    if (!b) return;
    actTab = b.dataset.tab === "order" ? "order" : "reservation";
    renderAtti();
  });
  function chiudiAttivita() {
    actKeyCorrente = ""; // una risposta in ritardo non tocca piu' niente
    actOverlay.hidden = true;
  }
  collegaChiusura(actOverlay, chiudiAttivita);
  function dataOra(iso: string): string {
    const d = new Date(iso);
    const gg = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
    const hh = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    return `${gg} · ${hh}`;
  }
  const STATO_ACT: Record<string, string> = {
    cancelled: tr("res.stCancelled"),
    noshow: tr("res.stNoshow"),
    done: tr("res.stDone"),
    confirmed: tr("res.stConfirmed"),
    seated: tr("res.stSeated"),
    paid: tr("cli.stPaid"),
  };
  function fmtMinAct(m: number): string {
    return m < 90 ? `${Math.max(1, Math.round(m))} min` : `${Math.floor(m / 60)} h ${String(Math.round(m) % 60).padStart(2, "0")}`;
  }
  const actFlags = document.getElementById("ca-flags") as HTMLDivElement;
  let actFlagCliente: Cliente | null = null;
  function renderActFlags(c: Cliente) {
    actFlagCliente = c;
    const parti: string[] = [];
    if (c.email) {
      const optout = Boolean(c.newsletter_optout);
      parti.push(
        `<div class="cl-row2"><div><span class="f-label">${tr("tab.marketing.news")}</span><p class="cl-hint ${optout ? "warn" : "ok"}">${optout ? tr("cli.optedOut") : tr("cli.optedIn")}</p></div><button type="button" class="switch" role="switch" aria-checked="${optout ? "false" : "true"}" aria-label="${tr("tab.marketing.news")}" data-aflag="news"><span class="track"></span></button></div>`
      );
    }
    const bl = Boolean(c.blocked);
    parti.push(
      `<div class="cl-row2"><div><span class="f-label">${tr("nav.reservations")}</span><p class="cl-hint ${bl ? "warn" : "ok"}">${bl ? tr("cli.blockedShort") : tr("cli.allowedShort")}</p></div><button type="button" class="switch" role="switch" aria-checked="${bl ? "false" : "true"}" aria-label="${tr("nav.reservations")}" data-aflag="block"><span class="track"></span></button></div>`
    );
    actFlags.innerHTML = parti.join("");
  }
  actFlags.addEventListener("click", async (e) => {
    const btn = (e.target as HTMLElement).closest("button[data-aflag]") as HTMLButtonElement | null;
    if (!btn || !actFlagCliente) return;
    const c = actFlagCliente;
    const which = btn.dataset.aflag;
    const nuovoOptout = which === "news" ? !Boolean(c.newsletter_optout) : Boolean(c.newsletter_optout);
    const nuovoBlocked = which === "block" ? !Boolean(c.blocked) : Boolean(c.blocked);
    btn.disabled = true;
    try {
      const idSalvato = await salvaCliente({
        id: c.id ?? null,
        match_email: c.email,
        match_phone: c.phone,
        name: c.name,
        email: c.email,
        phone: c.phone,
        photo_url: c.photo_url ?? null,
        newsletter_optout: nuovoOptout,
        blocked: nuovoBlocked,
      });
      c.id ??= idSalvato; // esisteva solo negli ordini: adesso ha la sua riga
      c.newsletter_optout = nuovoOptout;
      c.blocked = nuovoBlocked;
      if (actFlagCliente === c) renderActFlags(c);
      avvisa(tr("cli.clientModified"));
      void clientiCambiati();
    } catch (err) {
      avvisa(err instanceof Error && !(err instanceof TypeError) ? err.message : tr("res.connErr"), { errore: true });
    } finally {
      btn.disabled = false;
    }
  });
  async function apriAttivita(c: Cliente) {
    // Ogni apertura ha il suo numero: le risposte della precedente, o di
    // una scheda gia' chiusa, si buttano.
    const mioKey = `${++giro}`;
    actKeyCorrente = mioKey;
    const titleEl = document.getElementById("ca-name") as HTMLElement;
    titleEl.textContent = c.name || "—";
    if (eNuovo(c))
      titleEl.insertAdjacentHTML("beforeend", `<span class="ca-new">${tr("cli.new")}</span>`);
    const cont: string[] = [];
    if (c.phone) cont.push(`<span class="r-c">${ICO_TEL}<a href="tel:${esc(c.phone.replace(/\s/g, ""))}">${esc(c.phone)}</a></span>`);
    if (c.email) cont.push(`<span class="r-c">${ICO_MAIL}<a href="mailto:${esc(c.email)}">${esc(c.email)}</a></span>`);
    (document.getElementById("ca-contacts") as HTMLElement).innerHTML = cont.join("");

    const statsBox = document.getElementById("ca-stats") as HTMLDivElement;
    // Si apre SUBITO, con quello che si sa gia': il resto arriva dalla rete.
    statsBox.innerHTML = "";
    renderActFlags(c);
    actAtti = [];
    actNResa.textContent = actNOrd.textContent = "0";
    actList.innerHTML = "";
    actState.hidden = false;
    actState.textContent = tr("sup.loading");
    mostraModale(actOverlay);

    const auth = await authFresh();
    ordersHidden = !(await leggiPreferenze()).ordini;
    if (actKeyCorrente !== mioKey) return;
    (actTabsEl.querySelector('[data-tab="order"]') as HTMLElement).hidden = ordersHidden;

    const ordCount = c.orders ?? 0;
    const resaBase = c.reservations ?? 0;
    const noshowBase = c.noshows ?? 0;
    const rigaSt = (k: string, v: string, hl = false) => `<div class="st-row${hl ? " hl" : ""}"><span class="k">${k}</span><span class="v">${v}</span></div>`;
    const sezione = (ico: string, titolo: string, cnt: string, rows: string[], extra = "") =>
      rows.length ? `<div class="st-sec"><div class="st-sec-h">${ico}<span class="t">${titolo}</span><span class="cnt">${cnt}</span></div>${rows.join("")}${extra}</div>` : "";
    // I piatti piu' ordinati arrivano dopo, da una loro chiamata: li
    // teniamo qui insieme all'ultimo pacchetto di statistiche, cosi'
    // qualunque dei due arrivi per secondo ridisegna con tutto.
    type StatsEx = { total: number; noshows: number; cancelled: number; avg_people: number | null; avg_lead_min: number | null; avg_table_min: number | null; avg_spent_cents: number | null };
    let exUltimo: StatsEx | null = null;
    let topPiatti: Array<{ name: string; qty: number }> = [];
    const renderStats = (ex: StatsEx | null) => {
      exUltimo = ex;
      const secs: string[] = [];
      if (ordCount > 0 && !ordersHidden) {
        const rows = [
          rigaSt(tr("cli.stSpent"), euro(c.total_cents ?? 0), true),
          rigaSt(tr("cli.avgBasket"), euro(Math.round((c.total_cents ?? 0) / ordCount))),
        ];
        const fav = topPiatti.length
          ? `<div class="st-fav"><span class="st-fav-lab">${esc(tr("ord.favItems"))}</span><div class="st-fav-chips">` +
            topPiatti
              .map((it) => `<span class="st-fav-chip"><span class="st-fav-n">${esc(it.name)}</span><span class="st-fav-q">\u00d7${it.qty}</span></span>`)
              .join("") +
            `</div></div>`
          : "";
        secs.push(sezione(ICO_ORD, tr("cli.stOrders"), String(ordCount), rows, fav));
      }
      const resaTot = ex ? ex.total : resaBase;
      const nsTot = ex ? ex.noshows : noshowBase;
      if (resaTot > 0 || nsTot > 0) {
        const rows: string[] = [];
        if (ex) rows.push(rigaSt(tr("res.cancellations"), String(ex.cancelled)));
        rows.push(rigaSt(tr("res.stNoshow"), nsTot > 0 ? `<span style="color:#ff8a8f">${nsTot}</span>` : "0"));
        if (ex && ex.avg_people != null) rows.push(rigaSt(tr("res.peopleAvg"), String(Math.round(ex.avg_people * 10) / 10).replace(".", ",")));
        if (ex && ex.avg_table_min != null) rows.push(rigaSt(tr("res.tableTimeAvg"), `~${fmtMinAct(ex.avg_table_min)}`));
        if (ex && ex.avg_lead_min != null) {
          const m = ex.avg_lead_min;
          const lbl = m < 90 ? `${Math.max(1, Math.round(m))} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} j`;
          rows.push(rigaSt(tr("res.bookInAdvance"), `~${lbl}`));
        }
        if (ex && ex.avg_spent_cents != null) {
          const eur = (ex.avg_spent_cents / 100).toFixed(ex.avg_spent_cents % 100 ? 2 : 0).replace(".", ",");
          rows.push(rigaSt(tr("res.spendAvg"), `~${eur} €`, true));
        }
        secs.push(sezione(ICO_RESA, tr("nav.reservations"), String(resaTot), rows));
      }
      statsBox.innerHTML = secs.join("");
    };
    renderStats(null);
    if (c.email || c.phone) {
      const qs = new URLSearchParams({ client_stats: "1" });
      if (c.email) qs.set("client_email", c.email);
      if (c.phone) qs.set("client_phone", c.phone);
      fetch(`/api/admin/reservations?${qs.toString()}`, { headers: auth })
        .then(async (res) => {
          if (!res.ok || actKeyCorrente !== mioKey) return;
          const j = (await res.json()) as { total: number; noshows: number; cancelled: number; avg_people: number | null; avg_lead_min: number | null; avg_table_min: number | null; avg_spent_cents: number | null };
          renderStats(j);
        })
        .catch(() => { /* niente stats ricche: restano quelle base */ });
    }
    // I 5 piatti piu' ordinati: stessa chiamata che alimenta i preferiti
    // nel modale «Nuovo ordine», cosi' i due posti dicono la stessa cosa.
    if ((c.email || c.phone) && ordCount > 0 && !ordersHidden) {
      const qt = new URLSearchParams({ client_top: "1" });
      if (c.email) qt.set("email", c.email);
      if (c.phone) qt.set("phone", c.phone);
      fetch(`/api/admin/orders?${qt.toString()}`, { headers: auth })
        .then(async (res) => {
          if (!res.ok || actKeyCorrente !== mioKey) return;
          const j = (await res.json()) as { top_items?: Array<{ name: string; qty: number }> };
          topPiatti = (j.top_items ?? []).filter((it) => it && it.name);
          if (topPiatti.length) renderStats(exUltimo);
        })
        .catch(() => { /* niente preferiti: la sezione resta com'e' */ });
    }

    try {
      const res = await fetch("/api/admin/clients?activity=" + encodeURIComponent(c.key ?? ""), { headers: auth });
      if (actKeyCorrente !== mioKey) return;
      if (!res.ok) throw new Error();
      const j = (await res.json()) as {
        activity?: { type: string; when: string; label: string; status: string; amount_cents: number | null }[];
      };
      // Modulo ordini spento: gli ordini escono proprio dai dati, non
      // solo dalla vista. Cosi' non c'e' modo che il tab nascosto venga
      // scelto da solo e mostri una lista che non dovrebbe esistere.
      if (actKeyCorrente !== mioKey) return;
      actAtti = ((j.activity ?? []) as Att[]).filter((a) => !ordersHidden || a.type !== "order");
      const nResa = actAtti.filter((a) => a.type === "reservation").length;
      const nOrd = actAtti.filter((a) => a.type === "order").length;
      actNResa.textContent = String(nResa);
      actNOrd.textContent = String(nOrd);
      // Default: Prenotazioni (primo tab); Ordini solo se non ci sono
      // prenotazioni — e mai se il modulo ordini e' spento.
      actTab = nResa > 0 || ordersHidden ? "reservation" : "order";
      renderAtti();
    } catch {
      if (actKeyCorrente === mioKey) actState.textContent = tr("sup.load.error");
    }
  }
  return apriAttivita;
}
