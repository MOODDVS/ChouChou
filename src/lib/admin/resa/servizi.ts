/**
 * IL MODALE DEI SERVIZI (2/1/2027, roadmap M12): chiudere pranzo o cena di un
 * giorno, una fascia oraria, o fino alla riapertura.
 *
 *     <ModaliChiusure lang={lang} />      nel markup della pagina
 *     apriServizi();                      oggi
 *     apriServizi("2027-01-15");          quel giorno
 *
 * Il guscio e' `components/admin/modali/ModaleServizi.astro`.
 */
import { esc } from "../../esc";
import { dentroFasce, minutiDi as minFascia } from "../../fasceChiuse";
import { nomeServizio } from "../../reservationI18n";
import { conAttesa } from "../attesa";
import { collegaChiusura, mostraModale } from "../modale";
import { avvisa } from "../toast";
import { calendarioPrenotazioni } from "./calendario";
import { chiudiFascia, chiudiServizio, dilloMale, elencoFuturo, leggiChiusure, riapriFascia, riapriServizio, servizioFermo } from "./chiusure";
import {
  attivoSpeciale, caricaGiorno, dataFr, giornoResa, hhmm, isoOggi, isoPiuGiorni, LANG, minutiOra,
  preparaPrenotazioni, RAGIONE_FR, serveGiorno, serviziInMinuti, tr,
} from "./dati";
import type { GiornoResa } from "./tipi";

let apri: ((data?: string) => Promise<void>) | null = null;

export function apriServizi(data?: string): void { void (apri ??= avvia())(data); }

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): (data?: string) => Promise<void> {
  const svOverlay = document.getElementById("sv-overlay") as HTMLDivElement;
  const svList = document.getElementById("sv-list") as HTMLDivElement;
  const svDateIn = document.getElementById("sv-datein") as HTMLInputElement;
  const dp = calendarioPrenotazioni();
  let svData = isoOggi(); // il giorno su cui si agisce
  let info: GiornoResa | null = null; // le sue prenotazioni, e se e' un giorno speciale
  let svLista: { service_key: string; reason: string }[] = [];
  let svPerm: string[] = []; // chiusi «fino alla riapertura»
  // Fasce orarie chiuse dentro i servizi (#105), e il servizio su cui e'
  // aperto il modulo «Fermer une plage».
  type SvFascia = { id: string; service_key: string; from: string; to: string; reason: string; pickup: boolean };
  let svFasce: SvFascia[] = [];
  let svFasceMancanti = false;
  let svForm: { key: string; da: number; a: number; reason: "full" | "closed"; pickup: boolean } | null = null;

  /** Gli orari prenotabili di un service (stesso passo del widget). */
  function svOrari(sv: { da: number; a: number; slot: number }): number[] {
    const out: number[] = [];
    for (let m = sv.da; m <= sv.a; m += sv.slot) out.push(m);
    return out;
  }
  /** "18:30, 18:45 · 21:00 – 22:30": gli orari raggruppati in tratti. */
  function svTratti(orari: number[], passo: number): string {
    const tratti: [number, number][] = [];
    for (const m of orari) {
      const u = tratti[tratti.length - 1];
      if (u && m - u[1] === passo) u[1] = m; else tratti.push([m, m]);
    }
    return tratti.map(([x, y]) => (x === y ? hhmm(x) : `${hhmm(x)} – ${hhmm(y)}`)).join(" · ");
  }
  const daFasce = (fs: SvFascia[]) => fs.map((f) => ({ da: f.from, a: f.to }));

  /** Il blocco delle fasce di un service: barra, fasce chiuse, modulo. */
  function svBloccoFasce(sv: { key: string; da: number; a: number; slot: number }, attivo: boolean): string {
    const mie = svFasce.filter((f) => f.service_key === sv.key);
    if (!attivo && !mie.length) return "";
    const orari = svOrari(sv);
    const barra = mie.length
      ? `<div class="sv-fa-barra" role="img" aria-label="${esc(mie.map((f) => `${f.from} – ${f.to}`).join(", "))}" style="grid-template-columns: repeat(${orari.length}, minmax(0, 1fr))">${orari
          .map((m) => `<span class="${dentroFasce(m, daFasce(mie)) ? "is-chiuso" : ""}"></span>`)
          .join("")}</div><div class="sv-fa-ore"><span>${hhmm(sv.da)}</span><span>${hhmm(sv.a)}</span></div>`
      : "";
    const chips = mie
      .map(
        (f) => `<div class="sv-fa-chip">
            <span class="sv-fa-ore-chip">${esc(f.from)} – ${esc(f.to)}</span>
            <span class="sv-fa-motivo${f.reason === "closed" ? " is-closed" : ""}">${f.reason === "closed" ? tr("res.rangeClosed") : tr("res.full")}</span>
            <button type="button" class="sv-fa-x" data-fid="${esc(f.id)}" aria-label="${esc(tr("res.rangeReopen"))} ${esc(f.from)} – ${esc(f.to)}" title="${esc(tr("res.rangeReopen"))}">✕</button>
          </div>`
      )
      .join("");
    let modulo = "";
    if (attivo && svForm && svForm.key === sv.key) {
      const f = svForm;
      const opDa = orari.filter((m) => m < sv.a).map((m) => `<option value="${m}"${m === f.da ? " selected" : ""}>${hhmm(m)}</option>`).join("");
      const opA = orari.concat(orari.includes(sv.a) ? [] : [sv.a]).filter((m) => m > f.da).map((m) => `<option value="${m}"${m === f.a ? " selected" : ""}>${hhmm(m)}</option>`).join("");
      // Cosa resta prenotabile con questa fascia in piu', e chi ha gia'
      // prenotato dentro.
      const tutte = daFasce(mie).concat([{ da: hhmm(f.da), a: hhmm(f.a) }]);
      const restano = orari.filter((m) => !dentroFasce(m, tutte));
      const gia = info
        ? info.rese.filter((r) => (r.status === "confirmed" || r.status === "seated") && r.service_key === sv.key && dentroFasce(minFascia(String(r.heure).slice(0, 5)), [{ da: hhmm(f.da), a: hhmm(f.a) }]))
        : [];
      modulo = `<div class="sv-fa-form">
          <div class="sv-fa-tit">${tr("res.rangeTitle")}</div>
          <div class="sv-fa-ore-sel">
            <label class="sv-fa-campo">${tr("res.rangeFrom")}<select class="sv-fa-da">${opDa}</select></label>
            <label class="sv-fa-campo">${tr("res.rangeTo")}<select class="sv-fa-a">${opA}</select></label>
          </div>
          <div class="f-label">${tr("res.rangeReason")}</div>
          <div class="sv-fa-motivi">
            <button type="button" class="sv-fa-mot${f.reason === "full" ? " is-on" : ""}" data-r="full" aria-pressed="${f.reason === "full"}"><b>${tr("res.full")}</b><span>${tr("res.rangeFullHelp")}</span></button>
            <button type="button" class="sv-fa-mot${f.reason === "closed" ? " is-on" : ""}" data-r="closed" aria-pressed="${f.reason === "closed"}"><b>${tr("res.rangeClosed")}</b><span>${tr("res.rangeClosedHelp")}</span></button>
          </div>
          <label class="sv-fa-pickup"><input type="checkbox" class="sv-fa-pk"${f.pickup ? " checked" : ""} /><span><b>${tr("res.rangePickup")}</b><br />${tr("res.rangePickupHelp")}</span></label>
          <div class="sv-fa-info">${restano.length ? `${tr("res.rangeStillOpen")} <b>${svTratti(restano, sv.slot)}</b>` : tr("res.rangeNoneLeft")}${gia.length ? `<br />${tr("res.rangeExisting")} <b>${gia.map((r) => `${String(r.heure).slice(0, 5)} ${esc(String(r.last_name ?? r.first_name ?? ""))}`).join(", ")}</b>` : ""}</div>
          <div class="sv-fa-btns">
            <button type="button" class="sv-fa-annulla">${tr("common.cancel")}</button>
            <button type="button" class="sv-fa-ok"${restano.length ? "" : " disabled"}>${tr("res.rangeConfirm")} ${hhmm(f.da)} – ${hhmm(f.a)}</button>
          </div>
        </div>`;
    }
    const add = attivo && !(svForm && svForm.key === sv.key) && !svFasceMancanti
      ? `<button type="button" class="sv-fa-add" data-k="${esc(sv.key)}">${mie.length ? tr("res.rangeAddOther") : tr("res.rangeAdd")}</button>`
      : "";
    return `<div class="sv-fasce">${barra}${chips}${modulo}${add}</div>`;
  }

  function svRender() {
    const spOpen = info?.speciale ?? false;
    const spServ = info?.serviziSpeciali ?? null;
    const servizi = serviziInMinuti().filter((sv) => (spOpen ? attivoSpeciale(sv, spServ) : serveGiorno(sv, svData)));
    if (!servizi.length) {
      svList.innerHTML = `<p class="sv-vuoto">${tr("res.noServiceConfig")}</p>`;
      return;
    }
    const oggi = svData === isoOggi();
    const adesso = minutiOra();
    svList.innerHTML = servizi
      .map((sv) => {
        const perm = svPerm.includes(sv.key);
        const chiusa = svLista.find((c) => c.service_key === sv.key);
        const passato = oggi && sv.a < adesso;
        const raisons = chiusa && !perm
          ? `<div class="sv-raisons">
               <button type="button" class="sv-raison${chiusa.reason === "full" ? " is-on" : ""}" data-k="${sv.key}" data-r="full">${tr("res.full")}</button>
               <button type="button" class="sv-raison${chiusa.reason === "closed" ? " is-on" : ""}" data-k="${sv.key}" data-r="closed">${tr("res.closedExcept")}</button>
             </div>`
          : "";
        // Fermé «jusqu'à réouverture»: lo switch per data non ha senso
        const stato = perm
          ? `<span class="sv-state is-perm">${tr("res.closedUntilReopenM")}</span>`
          : passato
            ? `<span class="sv-past-lab">${tr("res.serviceEnded")}</span>`
            : `<span class="sv-state">${chiusa ? tr("home.tagClosed") : tr("home.tagOpen")}</span>`;
        const switchHtml = perm
          ? ""
          : `<label class="switch">
              <input type="checkbox" data-k="${sv.key}" ${chiusa ? "" : "checked"} ${passato ? "disabled" : ""} />
              <span class="track"></span>
            </label>`;
        // «Chiudi fino alla riapertura» compare SOLO a servizio chiuso,
        // come le due pillole del motivo: a servizio aperto e' un'azione
        // che non c'entra ancora niente, e riempiva ogni riga di un
        // bottone che non si usa quasi mai.
        // ⚠️ Quando la chiusura E' permanente il bottone resta: diventa
        // «Riapri», ed e' l'unico modo per tornare indietro.
        const permBtn = perm || chiusa
          ? `<button type="button" class="sv-permbtn${perm ? " is-on" : ""}" data-pk="${sv.key}">${perm ? tr("res.reopenService") : tr("res.closeUntilReopen")}</button>`
          : "";
        return `<div class="sv-row${passato ? " is-past" : ""}">
            <div class="sv-info">
              <div class="sv-nom">${esc(sv.label)}</div>
              <div class="sv-heures">${hhmm(sv.da)} – ${hhmm(sv.a)}</div>
            </div>
            ${stato}
            ${switchHtml}
            <div class="sv-actions">${raisons}${permBtn}</div>
            ${svBloccoFasce(sv, !perm && !chiusa && !passato)}
          </div>`;
      })
      .join("");
  }

  async function svCarica() {
    const per = svData;
    const [j] = await Promise.all([
      leggiChiusure("/api/admin/service-closures?date=" + per).catch(() => ({}) as Record<string, unknown>),
      giornoResa(per) ? null : caricaGiorno(per),
    ]);
    if (per !== svData) return; // nel frattempo si e' scelto un altro giorno
    info = giornoResa(per);
    svLista = (j.closures ?? []) as typeof svLista;
    svPerm = (j.permanent ?? []) as string[];
    svFasce = (j.ranges ?? []) as SvFascia[];
    svFasceMancanti = Boolean(j.ranges_missing);
    svRender();
  }

  const future = elencoFuturo(svOverlay, document.getElementById("sv-future") as HTMLDivElement, async () => {
    const j = await leggiChiusure("/api/admin/service-closures?future=1");
    type C = { date: string; service_key: string; reason: string };
    // Servizi interi e fasce in una lista sola, per data: chi la legge vuole
    // sapere «cosa e' chiuso quel giorno», non in che tabella sta.
    return [
      ...((j.closures ?? []) as C[]).map((c) => ({
        data: c.date, ord: "", dati: { date: c.date, k: c.service_key },
        info: `<b>${esc(nomeServizio(c.service_key, LANG))}</b> · ${tr("res.rangeWhole")} — ${RAGIONE_FR[c.reason] ?? esc(c.reason)}`,
      })),
      ...((j.ranges ?? []) as (C & { id: string; from: string; to: string })[]).map((f) => ({
        data: f.date, ord: f.from, dati: { date: f.date, fid: f.id },
        info: `<b>${esc(nomeServizio(f.service_key, LANG))}</b> · ${esc(f.from)} – ${esc(f.to)} — ${f.reason === "closed" ? tr("res.rangeClosed") : tr("res.full")}`,
      })),
    ].sort((x, y) => (x.data === y.data ? x.ord.localeCompare(y.ord) : x.data.localeCompare(y.data)));
  }, async (d) => {
    await (d.fid ? riapriFascia(d.fid) : riapriServizio(d.date ?? "", d.k ?? ""));
    if (d.fid) svFasce = svFasce.filter((f) => f.id !== d.fid);
    else if (d.date === svData) svLista = svLista.filter((c) => c.service_key !== d.k);
    svRender();
  });

  function svImpostaData(iso: string) {
    svData = iso;
    svForm = null;
    info = null;
    svDateIn.dataset.iso = iso;
    svDateIn.value = dataFr(iso);
    (document.getElementById("sv-auj") as HTMLButtonElement).classList.toggle("is-on", iso === isoOggi());
    (document.getElementById("sv-dem") as HTMLButtonElement).classList.toggle("is-on", iso === isoPiuGiorni(isoOggi(), 1));
    svList.innerHTML = "";
    void svCarica();
  }

  /** Un cambio: si fa, si aggiorna quello che si vede, si dice se va male. */
  async function fai(azione: () => Promise<void>) {
    try { await azione(); } catch (e) { dilloMale(e); }
    svRender();
    void future.carica();
  }
  const svSalva = (key: string, reason: string | null) => fai(async () => {
    if (reason) await chiudiServizio(svData, key, reason); else await riapriServizio(svData, key);
    svLista = svLista.filter((c) => c.service_key !== key).concat(reason ? [{ service_key: key, reason }] : []);
  });
  const svSalvaPerm = (key: string, fermo: boolean) => fai(async () => {
    svPerm = ((await servizioFermo(key, fermo)).permanent ?? []) as string[];
    avvisa(fermo ? tr("res.serviceClosedReopen") : tr("res.serviceReopened"), { durata: 2500 });
  });
  const svRiapriFascia = (fid: string) => fai(async () => {
    await riapriFascia(fid);
    svFasce = svFasce.filter((f) => f.id !== fid);
  });
  const svSalvaFascia = () => fai(async () => {
    const f = svForm;
    if (!f) return;
    const j = await chiudiFascia(svData, f.key, f.reason, { from: hhmm(f.da), to: hhmm(f.a), pickup: f.pickup });
    svFasce = svFasce.concat([j.range as SvFascia]).sort((x, y) => x.from.localeCompare(y.from));
    svForm = null;
    avvisa(tr("res.rangeSaved"), { durata: 2500 });
  });

  svList.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.type !== "checkbox" || !t.dataset.k) return;
    // Spento = chiuso (ragione di default: Complet)
    void svSalva(t.dataset.k, t.checked ? null : "full");
  });
  svList.addEventListener("change", (e) => {
    const el = e.target as HTMLElement;
    if (!svForm) return;
    if (el.classList.contains("sv-fa-da")) {
      const da = Number((el as HTMLSelectElement).value);
      svForm.da = da;
      if (svForm.a <= da) {
        const sv = serviziInMinuti().find((s) => s.key === svForm!.key);
        svForm.a = Math.min(da + (sv?.slot ?? 30) * 4, sv?.a ?? da + 120);
        if (svForm.a <= da) svForm.a = da + (sv?.slot ?? 30);
      }
      svRender();
    } else if (el.classList.contains("sv-fa-a")) {
      svForm.a = Number((el as HTMLSelectElement).value);
      svRender();
    } else if (el.classList.contains("sv-fa-pk")) {
      svForm.pickup = (el as HTMLInputElement).checked;
    }
  });
  svList.addEventListener("click", (e) => {
    const tg = e.target as HTMLElement;
    const add = tg.closest(".sv-fa-add") as HTMLElement | null;
    if (add) {
      const sv = serviziInMinuti().find((s) => s.key === add.dataset.k);
      if (!sv) return;
      // Proposta di partenza: la prima ora libera, per un'ora (4 passi
      // da 15') o fino alla fine del service.
      const libere = svOrari(sv).filter((m) => m < sv.a && !dentroFasce(m, daFasce(svFasce.filter((f) => f.service_key === sv.key))));
      const da = libere[0] ?? sv.da;
      svForm = { key: sv.key, da, a: Math.min(da + sv.slot * 4, sv.a), reason: "full", pickup: true };
      if (svForm.a <= da) svForm.a = da + sv.slot;
      svRender();
      return;
    }
    if (tg.closest(".sv-fa-annulla")) { svForm = null; svRender(); return; }
    const mot = tg.closest(".sv-fa-mot") as HTMLElement | null;
    if (mot && svForm) { svForm.reason = mot.dataset.r === "closed" ? "closed" : "full"; svRender(); return; }
    const ok = tg.closest(".sv-fa-ok") as HTMLButtonElement | null;
    if (ok) { void conAttesa(ok, svSalvaFascia); return; }
    const x = tg.closest(".sv-fa-x") as HTMLElement | null;
    if (x) { void conAttesa(x, () => svRiapriFascia(x.dataset.fid ?? "")); return; }
  });
  svList.addEventListener("click", (e) => {
    const pb = (e.target as HTMLElement).closest<HTMLElement>(".sv-permbtn");
    if (pb) {
      const k = pb.dataset.pk ?? "";
      if (k) void svSalvaPerm(k, !svPerm.includes(k));
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLElement>(".sv-raison");
    if (b) void svSalva(b.dataset.k ?? "", b.dataset.r ?? "full");
  });

  const chiudi = () => { dp.chiudi(); svOverlay.hidden = true; };
  collegaChiusura(svOverlay, chiudi, () => dp.aperto());
  document.getElementById("sv-auj")?.addEventListener("click", () => svImpostaData(isoOggi()));
  document.getElementById("sv-dem")?.addEventListener("click", () => svImpostaData(isoPiuGiorni(isoOggi(), 1)));
  svDateIn.addEventListener("click", (e) => { e.stopPropagation(); dp.apri(svDateIn); });
  svDateIn.addEventListener("change", () => { if (svDateIn.dataset.iso) svImpostaData(svDateIn.dataset.iso); });

  return async (data) => {
    mostraModale(svOverlay);
    await preparaPrenotazioni(); // i servizi configurati, se la pagina non li ha
    svImpostaData(data ?? isoOggi());
    void future.carica();
  };
}
