/**
 * I MODALI DELLE PRENOTAZIONI SOPRA UN'ALTRA PAGINA (31/12/2026, 1/1/2027) —
 * la Sala del banco e la voce «Résa.» del palmare.
 *
 * Finche' i modali non sono componenti a se' (roadmap M12), si apre la pagina
 * Prenotazioni in modo «solo modale» (`?solo=1&…`) in una cornice trasparente
 * a tutto schermo: nuova (`nouvelle=1`), dettagli (`resa=<id>`), modifica
 * (`modifica=<id>`). La lista di oggi (`?colonna=1`) chiede i dettagli e la
 * modifica con un messaggio «rh-colonna»; chiusi i modali, la pagina solo
 * manda «rh-resa-solo» e la cornice sparisce.
 */
export function collegaModaliPrenotazione(opz: {
  /** La finestra della lista (`?colonna=1`) da cui arrivano le richieste. */
  colonna: () => Window | null | undefined;
  titolo?: string;
  /** Dopo la chiusura: rileggere quello che serve. */
  chiusi?: () => void;
}): (richiesta: string) => void {
  let cornice: HTMLIFrameElement | null = null;
  const apri = (richiesta: string) => {
    if (cornice) return;
    cornice = document.createElement("iframe");
    cornice.title = opz.titolo ?? "";
    // ⚠️ INVISIBILE finche' il modale non e' aperto (1/1/2027, video di
    // Enzo): mentre la pagina si carica, Safari dipinge la cornice di BIANCO
    // a tutto schermo — un lampo bianco a ogni «Nouvelle réservation».
    cornice.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;z-index:600;background:transparent;visibility:hidden";
    cornice.src = `/admin/reservations?solo=1&${richiesta}`;
    const questa = cornice;
    questa.addEventListener("load", () => {
      // Il modale si apre alla fine dello script della pagina: si aspetta lui
      // (al massimo 4 secondi, poi si mostra comunque).
      const inizio = Date.now();
      const guarda = () => {
        if (cornice !== questa) return;
        let aperto = false;
        try { aperto = Boolean(questa.contentDocument?.querySelector(".md-overlay:not([hidden])")); } catch { aperto = true; }
        if (aperto || Date.now() - inizio > 4000) { questa.style.visibility = ""; return; }
        window.setTimeout(guarda, 40);
      };
      guarda();
    }, { once: true });
    document.body.appendChild(cornice);
  };
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin) return;
    const m = e.data as { tipo?: string; azione?: string; id?: string } | null;
    if (m?.tipo === "rh-resa-solo" && e.source === cornice?.contentWindow) {
      cornice?.remove();
      cornice = null;
      opz.chiusi?.();
      return;
    }
    if (m?.tipo === "rh-colonna" && e.source === opz.colonna() && /^[0-9a-f-]{36}$/i.test(String(m.id ?? ""))) {
      if (m.azione === "dettagli") apri(`resa=${encodeURIComponent(String(m.id))}`);
      if (m.azione === "modifica") apri(`modifica=${encodeURIComponent(String(m.id))}`);
    }
  });
  return apri;
}
