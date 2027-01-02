/**
 * SI CHIUDE UNA SEZIONE CHE HA DELLE PRENOTAZIONI (2/1/2027, roadmap M12):
 * spostarle, annullarle con un'email, o richiamare il cliente.
 *
 *     if (!(await chiediImpatto(data, zona))) return;   // ci ha ripensato
 *
 * Rende `true` se si puo' chiudere (nessuna prenotazione, o decisioni prese e
 * applicate), `false` se si e' annullato o le decisioni non sono partite.
 */
import { esc } from "../../esc";
import { authFresh } from "../auth";
import { collegaChiusura, mostraModale } from "../modale";
import { avvisa } from "../toast";
import { dilloMale } from "./chiusure";
import { tr } from "./dati";

interface Prenotazione { id: string; heure: string; people: number; first_name: string; last_name: string }
interface Sezione { name: string; seats: number; booked: number }
type Domanda = (data: string, zona: string, prenotazioni: Prenotazione[], sezioni: Sezione[]) => Promise<boolean>;
let domanda: Domanda | null = null;

export async function chiediImpatto(data: string, zona: string): Promise<boolean> {
  const r = await fetch(`/api/admin/zone-closure-impact?date=${data}&zone=${encodeURIComponent(zona)}`, { headers: await authFresh() });
  // ⚠️ Se non si riesce a sapere chi ha prenotato NON si chiude: prima si
  // andava avanti, e quelle persone non le avvisava nessuno.
  if (!r.ok) throw new Error(tr("sup.load.error"));
  const j = (await r.json()) as { reservations?: Prenotazione[]; sections?: Sezione[] };
  if (!j.reservations?.length) return true;
  return (domanda ??= avvia())(data, zona, j.reservations, j.sections ?? []);
}

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): Domanda {
  const overlay = document.getElementById("im-overlay") as HTMLDivElement;
  const titolo = document.getElementById("im-titolo") as HTMLElement;
  const testo = document.getElementById("im-testo") as HTMLElement;
  const posti = document.getElementById("im-posti") as HTMLDivElement;
  const lista = document.getElementById("im-lista") as HTMLDivElement;
  const ok = document.getElementById("im-ok") as HTMLButtonElement;
  let caso: { data: string; zona: string; prenotazioni: Prenotazione[]; sezioni: Sezione[] } | null = null;
  let rispondi: ((si: boolean) => void) | null = null;

  const fine = (si: boolean) => {
    overlay.hidden = true;
    rispondi?.(si);
    rispondi = null;
  };
  const scelte = () => [...lista.querySelectorAll<HTMLSelectElement>("select")];

  /** Quanti posti restano in ogni sezione con le scelte fatte. */
  function ricalcola() {
    if (!caso) return;
    const carico = new Map(caso.sezioni.map((s) => [s.name, s.booked]));
    for (const sl of scelte()) {
      if (!sl.value.startsWith("move:")) continue;
      const z = sl.value.slice(5);
      carico.set(z, (carico.get(z) ?? 0) + (caso.prenotazioni.find((x) => x.id === sl.dataset.id)?.people ?? 0));
    }
    posti.innerHTML = caso.sezioni.map((s) => {
      const n = carico.get(s.name) ?? 0;
      const troppi = n > s.seats;
      return `<span class="im-posto${troppi ? " is-troppi" : ""}">${esc(s.name)} : ${n}/${s.seats}${troppi ? " ⚠" : ""}</span>`;
    }).join("") || `<span class="im-posto">${tr("res.noOtherSection")}</span>`;
  }

  collegaChiusura(overlay, () => fine(false));
  lista.addEventListener("change", ricalcola);
  ok.addEventListener("click", async () => {
    if (!caso) return;
    ok.disabled = true;
    try {
      const r = await fetch("/api/admin/zone-closure-impact", {
        method: "POST",
        headers: await authFresh(),
        body: JSON.stringify({
          date: caso.data, zone: caso.zona,
          decisions: scelte().map((sl) => (sl.value.startsWith("move:")
            ? { id: sl.dataset.id, action: "move", toZone: sl.value.slice(5) }
            : { id: sl.dataset.id, action: sl.value })),
        }),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string; moved?: number; cancelled?: number; recontact?: number };
      if (!r.ok) throw new Error(j.error || tr("ord.errShort"));
      avvisa(`${j.moved ?? 0} ${tr("res.movedN")} · ${j.cancelled ?? 0} ${tr("res.cancelledN")} · ${j.recontact ?? 0} ${tr("res.toRecontactN")}`);
      fine(true);
    } catch (e) {
      dilloMale(e); // il modale resta: le scelte sono ancora li'
    } finally { ok.disabled = false; }
  });

  return (data, zona, prenotazioni, sezioni) => {
    caso = { data, zona, prenotazioni, sezioni };
    titolo.textContent = `${tr("home.closing")} · ${zona}`;
    testo.textContent = `${prenotazioni.length} ${tr("res.closureImpactMsg")}`;
    // La proposta: la prima sezione dove ci stanno, se no si annulla.
    const carico = new Map(sezioni.map((s) => [s.name, s.booked]));
    lista.innerHTML = prenotazioni.map((r) => {
      const dove = (sezioni.find((s) => s.seats - (carico.get(s.name) ?? 0) >= r.people) ?? sezioni[0])?.name;
      if (dove) carico.set(dove, (carico.get(dove) ?? 0) + r.people);
      const proposta = dove ? `move:${dove}` : "cancel";
      const voce = (v: string, t: string) => `<option value="${esc(v)}"${v === proposta ? " selected" : ""}>${esc(t)}</option>`;
      return `<div class="im-riga">
          <div class="im-chi"><b>${esc(`${r.first_name} ${r.last_name}`.trim())}</b><span>${esc(String(r.heure).slice(0, 5))} · ${r.people} ${tr("home.covers")}</span></div>
          <select data-id="${esc(r.id)}" aria-label="${esc(`${r.first_name} ${r.last_name}`.trim())}">
            ${sezioni.map((s) => voce(`move:${s.name}`, `${tr("res.moveTo")} ${s.name}`)).join("")}
            ${voce("cancel", tr("res.cancelEmail"))}${voce("recontact", tr("res.recontact"))}
          </select>
        </div>`;
    }).join("");
    ricalcola();
    ok.disabled = false;
    mostraModale(overlay);
    return new Promise<boolean>((risolvi) => { rispondi = risolvi; });
  };
}
