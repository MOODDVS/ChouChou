/**
 * IL MODALE DELLE SEZIONI (2/1/2027, roadmap M12): chiudere la terrazza un
 * giorno o fino alla riapertura, e l'ordine in cui si riempiono le sale.
 *
 *     <ModaliChiusure lang={lang} />      nel markup della pagina
 *     apriSezioni();                      oggi
 *     apriSezioni("2027-01-15");          quel giorno
 *
 * Il guscio e' `components/admin/modali/ModaleSezioni.astro`. Chiudendo una
 * sezione con delle prenotazioni, prima si chiede cosa farne (`impatto.ts`).
 */
import { esc } from "../../esc";
import { authFresh } from "../auth";
import { collegaChiusura, mostraModale } from "../modale";
import { avvisa } from "../toast";
import { calendarioPrenotazioni } from "./calendario";
import { chiudiSezione, dilloMale, elencoFuturo, leggiChiusure, riapriSezione, sezioneFerma } from "./chiusure";
import { dataFr, isoOggi, isoPiuGiorni, preparaPrenotazioni, RAGIONE_FR, resa, tr } from "./dati";
import { chiediImpatto } from "./impatto";

let apri: ((data?: string) => Promise<void>) | null = null;

export function apriSezioni(data?: string): void { void (apri ??= avvia())(data); }

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): (data?: string) => Promise<void> {
  const znOverlay = document.getElementById("zn-overlay") as HTMLDivElement;
  const znList = document.getElementById("zn-list") as HTMLDivElement;
  const znDateIn = document.getElementById("zn-datein") as HTMLInputElement;
  const dp = calendarioPrenotazioni();
  let znData = isoOggi();
  let znLista: { zone: string; reason: string }[] = [];
  let znPerm: string[] = []; // chiuse «fino alla riapertura»
  let znPrio: string[] = []; // l'ordine di riempimento (la prima si riempie prima)

  function znRender() {
    const zone = resa.cfg.zones ?? [];
    if (!zone.length) {
      znList.innerHTML = `<p class="sv-vuoto">${tr("res.noSectionConfig")}</p>`;
      return;
    }
    const posPrio = (z: string) => { const i = znPrio.indexOf(z); return i === -1 ? 999 : i; };
    const ordinate = [...zone].sort((a, b) => posPrio(a) - posPrio(b));
    znList.innerHTML = ordinate
      .map((z, i) => {
        const perm = znPerm.includes(z);
        const chiusa = znLista.find((c) => c.zone === z);
        const posti = resa.cfg.zone_seats?.[z] ?? 0;
        const raisons = chiusa && !perm
          ? `<div class="sv-raisons">
               <button type="button" class="sv-raison${chiusa.reason === "full" ? " is-on" : ""}" data-z="${esc(z)}" data-r="full">${tr("res.full")}</button>
               <button type="button" class="sv-raison${chiusa.reason === "closed" ? " is-on" : ""}" data-z="${esc(z)}" data-r="closed">${tr("res.closedExcept")}</button>
             </div>`
          : "";
        const stato = perm
          ? `<span class="sv-state is-perm">${tr("res.closedUntilReopenF")}</span>`
          : `<span class="sv-state">${chiusa ? tr("home.closed") : tr("home.open")}</span>`;
        const switchHtml = perm
          ? ""
          : `<label class="switch">
              <input type="checkbox" data-z="${esc(z)}" ${chiusa ? "" : "checked"} />
              <span class="track"></span>
            </label>`;
        // Stessa regola delle sale: compare solo a sala chiusa.
        const permBtn = perm || chiusa
          ? `<button type="button" class="sv-permbtn${perm ? " is-on" : ""}" data-pz="${esc(z)}">${perm ? tr("res.reopenSection") : tr("res.closeUntilReopen")}</button>`
          : "";
        return `<div class="sv-row" data-zrow="${esc(z)}">
            <span class="zn-grip" title="${tr("res.dragPriority")}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="17" x2="20" y2="17" /></svg></span>
            <span class="zn-prio">${i + 1}</span>
            <div class="sv-info">
              <div class="sv-nom">${esc(z)}</div>
              <div class="sv-heures">${posti ? `${posti} ${tr("res.covers")}` : ""}</div>
            </div>
            ${stato}
            ${switchHtml}
            <div class="sv-actions">${raisons}${permBtn}</div>
          </div>`;
      })
      .join("");
  }

  async function znCarica() {
    const per = znData;
    const j = await leggiChiusure("/api/admin/zone-closures?date=" + per).catch(() => ({}) as Record<string, unknown>);
    if (per !== znData) return; // nel frattempo si e' scelto un altro giorno
    znLista = (j.closures ?? []) as typeof znLista;
    znPerm = (j.permanent ?? []) as string[];
    znRender();
  }

  const future = elencoFuturo(znOverlay, document.getElementById("zn-future") as HTMLDivElement, async () => {
    const j = await leggiChiusure("/api/admin/zone-closures?future=1");
    return ((j.closures ?? []) as { date: string; zone: string; reason: string }[]).map((c) => ({
      data: c.date, dati: { date: c.date, z: c.zone },
      info: `<b>${esc(c.zone)}</b> — ${RAGIONE_FR[c.reason] ?? esc(c.reason)}`,
    }));
  }, async (d) => {
    await riapriSezione(d.date ?? "", d.z ?? "");
    if (d.date === znData) { znLista = znLista.filter((c) => c.zone !== d.z); znRender(); }
  });

  function znImpostaData(iso: string) {
    znData = iso;
    znDateIn.dataset.iso = iso;
    znDateIn.value = dataFr(iso);
    (document.getElementById("zn-auj") as HTMLButtonElement).classList.toggle("is-on", iso === isoOggi());
    (document.getElementById("zn-dem") as HTMLButtonElement).classList.toggle("is-on", iso === isoPiuGiorni(isoOggi(), 1));
    znList.innerHTML = "";
    void znCarica();
  }

  async function fai(azione: () => Promise<void>) {
    try { await azione(); } catch (e) { dilloMale(e); }
    znRender();
    void future.carica();
  }
  const znSalva = (zona: string, reason: string | null) => fai(async () => {
    if (reason === "closed" && !(await chiediImpatto(znData, zona))) return;
    if (reason) await chiudiSezione(znData, zona, reason); else await riapriSezione(znData, zona);
    znLista = znLista.filter((c) => c.zone !== zona).concat(reason ? [{ zone: zona, reason }] : []);
  });
  const znSalvaPerm = (zona: string, ferma: boolean) => fai(async () => {
    znPerm = ((await sezioneFerma(zona, ferma)).permanent ?? []) as string[];
    avvisa(ferma ? tr("res.sectionClosedReopen") : tr("res.sectionReopened"), { durata: 2500 });
  });

  // ---- L'ordine di riempimento: si trascina dalla maniglia. Lo usa
  // l'assegnazione dei tavoli quando il cliente sceglie «Indifférent».
  let znDrag: HTMLElement | null = null;
  function znNumeri() {
    [...znList.querySelectorAll(".zn-prio")].forEach((el, i) => { el.textContent = String(i + 1); });
  }
  async function znSalvaPrio() {
    const ordine = ([...znList.querySelectorAll(".sv-row")] as HTMLElement[])
      .map((r) => r.dataset.zrow ?? "")
      .filter(Boolean);
    try {
      const r = await fetch("/api/admin/tables", { method: "PUT", headers: await authFresh(), body: JSON.stringify({ priority: ordine }) });
      if (!r.ok) throw new Error(tr("common.saveErr"));
      znPrio = resa.piano.priorita = ordine;
      avvisa(tr("res.prioritySaved"), { durata: 2500 });
    } catch (e) { dilloMale(e); znRender(); }
  }
  znList.addEventListener("pointerdown", (e) => {
    const grip = (e.target as HTMLElement).closest(".zn-grip") as HTMLElement | null;
    if (!grip) return;
    const row = grip.closest(".sv-row") as HTMLElement | null;
    if (!row) return;
    e.preventDefault();
    znDrag = row;
    row.classList.add("zn-dragging");
    try { grip.setPointerCapture(e.pointerId); } catch { /* ok */ }
  });
  znList.addEventListener("pointermove", (e) => {
    if (!znDrag) return;
    const righe = [...znList.querySelectorAll(".sv-row")] as HTMLElement[];
    let posato = false;
    for (const r of righe) {
      if (r === znDrag) continue;
      const b = r.getBoundingClientRect();
      if (e.clientY < b.top + b.height / 2) {
        if (r !== znDrag.nextElementSibling) znList.insertBefore(znDrag, r);
        posato = true;
        break;
      }
    }
    if (!posato && znList.lastElementChild !== znDrag) znList.appendChild(znDrag);
    znNumeri();
  });
  const znFineDrag = () => {
    if (!znDrag) return;
    znDrag.classList.remove("zn-dragging");
    znDrag = null;
    znNumeri();
    void znSalvaPrio();
  };
  znList.addEventListener("pointerup", znFineDrag);
  znList.addEventListener("pointercancel", () => {
    if (!znDrag) return;
    znDrag.classList.remove("zn-dragging");
    znDrag = null;
    znRender(); // annullato: si torna all'ordine salvato
  });

  znList.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.type !== "checkbox" || !t.dataset.z) return;
    // Spento = chiusa (ragione di default: Fermeture exceptionnelle)
    void znSalva(t.dataset.z, t.checked ? null : "closed");
  });
  znList.addEventListener("click", (e) => {
    const pb = (e.target as HTMLElement).closest<HTMLElement>(".sv-permbtn");
    if (pb) {
      const z = pb.dataset.pz ?? "";
      if (z) void znSalvaPerm(z, !znPerm.includes(z));
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLElement>(".sv-raison");
    if (b?.dataset.z) void znSalva(b.dataset.z, b.dataset.r ?? "closed");
  });

  const chiudi = () => { dp.chiudi(); znOverlay.hidden = true; };
  collegaChiusura(znOverlay, chiudi, () => dp.aperto());
  document.getElementById("zn-auj")?.addEventListener("click", () => znImpostaData(isoOggi()));
  document.getElementById("zn-dem")?.addEventListener("click", () => znImpostaData(isoPiuGiorni(isoOggi(), 1)));
  znDateIn.addEventListener("click", (e) => { e.stopPropagation(); dp.apri(znDateIn); });
  znDateIn.addEventListener("change", () => { if (znDateIn.dataset.iso) znImpostaData(znDateIn.dataset.iso); });

  return async (data) => {
    mostraModale(znOverlay);
    await preparaPrenotazioni(); // le sezioni e il loro ordine, se la pagina non li ha
    znPrio = resa.piano.priorita;
    znImpostaData(data ?? isoOggi());
    void future.carica();
  };
}
