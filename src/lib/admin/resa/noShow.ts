/**
 * IL MODALE NO-SHOW (1/1/2027, roadmap M12): lo storico del cliente, la
 * notifica facoltativa e il blocco per le prossime volte.
 *
 *     apriNoShow(prenotazione);
 *
 * Il guscio e' `components/admin/modali/ModaleNoShow.astro`.
 */
import { authFresh } from "../auth";
import { collegaChiusura, mostraModale } from "../modale";
import { avvisa } from "../toast";
import { cambiaStato } from "./azioni";
import { tr } from "./dati";
import type { Resa } from "./tipi";

let apri: ((r: Resa) => Promise<void>) | null = null;

export function apriNoShow(r: Resa): void {
  void (apri ??= avvia())(r);
}

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): (r: Resa) => Promise<void> {
  // ---- Modale No-show: storico cliente + notifica facoltativa + blocco ----
  const nsOverlay = document.getElementById("ns-overlay") as HTMLDivElement;
  const nsBlock = document.getElementById("ns-block") as HTMLInputElement;
  let nsR: Resa | null = null;
  function chiudiNs() { nsOverlay.hidden = true; nsR = null; }
  async function apriNs(r: Resa) {
    nsR = r;
    nsBlock.checked = false;
    (document.getElementById("ns-name") as HTMLElement).textContent =
      `${r.first_name} ${r.last_name}`.trim() || tr("res.reservation");
    const lab = document.getElementById("ns-hist-lab") as HTMLElement;
    const cnt = document.getElementById("ns-count") as HTMLElement;
    lab.textContent = "…"; cnt.textContent = "";
    mostraModale(nsOverlay);
    // Storico no-show del cliente (per email/telefono), best-effort.
    try {
      const qs = new URLSearchParams({ client_stats: "1" });
      if (r.email) qs.set("client_email", r.email);
      if (r.phone) qs.set("client_phone", r.phone);
      const res = await fetch("/api/admin/reservations?" + qs.toString(), { headers: await authFresh() });
      const j = await res.json();
      const n = Number(j?.noshows ?? 0);
      if (nsR !== r) return; // modale chiuso/cambiato nel frattempo
      if (n > 0) { lab.textContent = tr("res.nsPrevLabel"); cnt.textContent = String(n); }
      else { lab.textContent = tr("res.nsFirst"); cnt.textContent = ""; }
    } catch {
      lab.textContent = tr("res.nsFirst"); cnt.textContent = "";
    }
  }
  // Blocca il cliente per le prossime prenotazioni (riusa /api/admin/clients).
  async function bloccaCliente(r: Resa) {
    try {
      await fetch("/api/admin/clients", {
        method: "PATCH",
        headers: await authFresh(),
        body: JSON.stringify({
          match_email: r.email || "",
          match_phone: r.phone || "",
          name: `${r.first_name} ${r.last_name}`.trim() || (r.email || r.phone || "—"),
          email: r.email || "",
          phone: r.phone || "",
          blocked: true,
        }),
      });
      avvisa(tr("res.nsBlockedOk"));
    } catch { /* best-effort: il no-show resta comunque salvato */ }
  }
  async function confermaNs(notify: boolean) {
    const r = nsR;
    const blocca = nsBlock.checked;
    chiudiNs();
    if (!r) return;
    if (blocca) await bloccaCliente(r);
    await cambiaStato(r.id, "noshow", undefined, notify);
  }
  collegaChiusura(nsOverlay, chiudiNs);
  (document.getElementById("ns-notify") as HTMLElement).addEventListener("click", () => void confermaNs(true));
  (document.getElementById("ns-silent") as HTMLElement).addEventListener("click", () => void confermaNs(false));
  return apriNs;
}
