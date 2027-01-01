/**
 * IL MODALE DELL'INCASSO COL QR (1/1/2027, roadmap M12; nato il 26/10/2026).
 *
 *     apriQrIncasso([id, …]);
 *
 * Il QR del pagamento Stripe del tavolo: il cliente lo inquadra col telefono.
 * Il webhook segna pagati gli ordini; qui si guarda ogni quattro secondi, e
 * quando non sono piu' da incassare si dice «Paiement reçu» e si chiude.
 * Chiuso a mano, il pagamento resta valido (30 minuti).
 */
import { authFresh } from "../auth";
import { collegaChiusura, mostraModale } from "../modale";
import { avvisa } from "../toast";
import { ordiniCambiati } from "./azioni";
import { euro, tr } from "./dati";
import type { Order } from "./tipi";

let apri: ((ids: string[]) => Promise<void>) | null = null;

export function apriQrIncasso(ids: string[]): void {
  if (ids.length) void (apri ??= avvia())(ids);
}

/** Ancora da incassare? `null` = non si e' potuto sapere, si riprova. */
async function ancoraDaIncassare(ids: string[]): Promise<boolean | null> {
  try {
    const r = await fetch("/api/admin/orders", { headers: await authFresh() });
    if (!r.ok) return null;
    const lista = ((await r.json()) as { orders?: Order[] }).orders ?? [];
    return ids.some((id) => lista.some((o) => o.id === id && o.status === "pending" && o.payment_method === "onsite"));
  } catch { return null; }
}

/** Aggancia il modale, UNA volta, alla prima apertura. */
function avvia(): (ids: string[]) => Promise<void> {
  const qrOverlay = document.getElementById("qr-overlay") as HTMLDivElement;
  const img = document.getElementById("qr-img") as HTMLElement;
  const tot = document.getElementById("qr-tot") as HTMLElement;
  const stato = document.getElementById("qr-stato") as HTMLElement;
  let volta = 0; // quale apertura: una risposta in ritardo non tocca la successiva
  let giro = 0;
  const chiudi = () => { volta++; window.clearInterval(giro); qrOverlay.hidden = true; };
  collegaChiusura(qrOverlay, chiudi);

  return async (ids) => {
    const mia = ++volta;
    window.clearInterval(giro);
    img.innerHTML = '<span class="qr-attesa">…</span>';
    tot.textContent = "";
    stato.textContent = tr("ord.qrWait");
    stato.classList.remove("is-ok");
    mostraModale(qrOverlay);
    try {
      const r = await fetch("/api/admin/qr-incasso", { method: "POST", headers: await authFresh(), body: JSON.stringify({ ids }) });
      const j = (await r.json().catch(() => ({}))) as { error?: string; svg?: string; totale_cents?: number };
      if (mia !== volta) return;
      if (!r.ok || !j.svg) { chiudi(); avvisa(j.error || tr("ord.errShort"), { errore: true, durata: 5000 }); return; }
      img.innerHTML = j.svg;
      tot.textContent = euro(Number(j.totale_cents) || 0);
    } catch {
      if (mia === volta) { chiudi(); avvisa(tr("err.network"), { errore: true, durata: 5000 }); }
      return;
    }
    // ⚠️ Con la scheda nascosta non si chiede niente (audit 3/11/2026).
    giro = window.setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const ancora = await ancoraDaIncassare(ids);
      if (mia !== volta || ancora !== false) return;
      window.clearInterval(giro);
      stato.textContent = `✓ ${tr("ord.qrPaid")}`;
      stato.classList.add("is-ok");
      void ordiniCambiati();
      window.setTimeout(() => { if (mia === volta) chiudi(); }, 2500);
    }, 4000);
  };
}
