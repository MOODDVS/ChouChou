/**
 * CHIUDERE UN MODALE — sempre nello stesso modo (1/1/2027, roadmap M12).
 *
 * ⚠️ LA REGOLA DEI MODALI (Enzo, 1/1/2027): «da ora in poi i modali saranno
 * elementi indipendenti sempre». Un modale e':
 *   1. un COMPONENTE col guscio (`components/admin/modali/*.astro`, dentro
 *      `<Modal>`) e il suo CSS in `src/styles/`;
 *   2. una FUNZIONE che lo apre (`lib/admin/…`), che si legge i dati da se' e
 *      avvisa quando ha cambiato qualcosa.
 * Niente modali scritti dentro una pagina: la seconda pagina che li vuole
 * deve solo metterci il componente e chiamare la funzione.
 */

/**
 * Sfondo, × e tutto cio' che porta `[data-md-close]`, piu' Esc.
 * `occupato`: c'e' qualcosa di aperto SOPRA il modale (un calendario, dei
 * suggerimenti)? Allora Esc e' per lui.
 */
export function collegaChiusura(overlay: HTMLElement, chiudi: () => void, occupato?: () => boolean): void {
  overlay.querySelectorAll("[data-md-close]").forEach((el) => el.addEventListener("click", chiudi));
  // In cattura: si guarda PRIMA che il calendario, con lo stesso Esc, si chiuda.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || overlay.hidden || occupato?.()) return;
    // Due modali uno sull'altro: Esc chiude solo quello davanti.
    const aperti = [...document.querySelectorAll<HTMLElement>(".md-overlay:not([hidden])")];
    if (aperti[aperti.length - 1] !== overlay) return;
    chiudi();
  }, true);
}

/**
 * Mostra il guscio e ci porta il FUOCO.
 *
 * ⚠️ Nella Sala il tocco arriva da una cornice (la colonna «Résa.»): il fuoco
 * restava la' dentro, e Esc andava alla cornice invece che al modale. Non si
 * toglie il fuoco a chi e' gia' dentro (un campo che si sta scrivendo).
 */
export function mostraModale(overlay: HTMLElement): void {
  overlay.hidden = false;
  const box = overlay.querySelector<HTMLElement>(".md-box");
  if (!box || box.contains(document.activeElement)) return;
  box.tabIndex = -1;
  box.focus({ preventScroll: true });
}
