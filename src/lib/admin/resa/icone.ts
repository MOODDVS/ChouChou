/**
 * LE ICONE DI UNA PRENOTAZIONE (1/1/2027): il canale da cui arriva, la riga
 * di testa dei dettagli, telefono ed email. Le usano la lista della pagina
 * Prenotazioni e i modali (`components/admin/modali`): un disegno solo.
 */
import { esc } from "../../esc";
import { iconaDiResa } from "../../sorgenteRegole";
import { ICONA_WALKIN, ICONA_PERSONE, ICONA_TAVOLO } from "../../iconeSala";
import { tr } from "./dati";

/** Origine della prenotazione: walk-in, telefono, sito web, Google… */
export const ICO_SRC: Record<string, string> = {
  walkin: ICONA_WALKIN,
  phone: '<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path d="m31.9 14.2c-2.8-6.4-7.9-11.5-14.2-14.1-.5-.2-1.1 0-1.3.6-.2.5 0 1.2.6 1.4 5.9 2.5 10.5 7.1 13.1 13 .2.4.5.6.9.6.1 0 .3 0 .4-.1.5-.2.7-.8.5-1.4z"/><path d="m16.4 7.8c3.6 1.5 6.4 4.3 8 7.9.2.4.5.6.9.6.1 0 .3 0 .4-.1.5-.2.7-.8.5-1.4-1.8-4.1-5-7.3-9-9-.5-.2-1.1 0-1.3.6-.3.5 0 1.1.5 1.4z"/><path d="m26.5 20.2c-.6-.6-1.2-.8-1.8-.8s-1.3.3-1.8.8c-.9.9-1.7 1.7-2.6 2.6-.1.1-.3.2-.4.2s-.2 0-.3-.1c-.6-.3-1.2-.6-1.7-.9-2.5-1.6-4.6-3.6-6.4-5.9-.9-1.1-1.7-2.3-2.3-3.7-.3-.2-.2-.4 0-.6.9-.8 1.7-1.7 2.6-2.5 1.2-1.2 1.2-2.6 0-3.8-.7-.7-1.3-1.3-2-2-.8-.8-1.5-1.5-2.2-2.1-.5-.6-1.2-.9-1.8-.9s-1.3.3-1.8.8c-.9.9-1.8 1.8-2.7 2.6-.8.8-1.2 1.8-1.3 2.9-.1 1.8.3 3.5.9 5.2 1.3 3.4 3.2 6.5 5.6 9.3 3.2 3.8 7 6.8 11.4 8.9 2 1 4.1 1.7 6.3 1.8h.4c1.4 0 2.6-.4 3.6-1.5.7-.8 1.6-1.6 2.4-2.4 1.2-1.2 1.2-2.6 0-3.8-1.4-1.3-2.7-2.7-4.1-4.1z"/></svg>',
  web: '<svg viewBox="0 0 51 51" fill="currentColor" aria-hidden="true"><g clip-rule="evenodd" fill-rule="evenodd"><path d="m25.75 5.83301c-10.643 0-19.27081 8.62789-19.27081 19.27079 0 10.643 8.62781 19.2709 19.27081 19.2709.863 0 1.5625.6995 1.5625 1.5625 0 .8629-.6995 1.5625-1.5625 1.5625-12.3689 0-22.39581-10.027-22.39581-22.3959 0-12.3688 10.02691-22.39579 22.39581-22.39579s22.3959 10.02699 22.3959 22.39579c0 .863-.6996 1.5625-1.5625 1.5625-.863 0-1.5625-.6995-1.5625-1.5625 0-10.6429-8.6279-19.27079-19.2709-19.27079z"/><path d="m26.8884 3.12887c.6873-.52188 1.6675-.38782 2.1893.29943l-1.2443.94495c1.2443-.94495 1.2447-.94447 1.2451-.94396l.0009.00117.0022.00292.0061.00812.0189.02531c.0154.0209.0367.04981.0633.08663.0532.07362.1279.17889.221.31482.1862.2718.4463.66657.7553 1.17654.6178 1.01943 1.4334 2.50252 2.2467 4.387 1.6256 3.7663 3.253 9.1611 3.253 15.6719 0 .863-.6996 1.5625-1.5625 1.5625-.863 0-1.5625-.6995-1.5625-1.5625 0-5.9891-1.4977-10.9596-2.9971-14.4335-.7492-1.73567-1.4961-3.09144-2.0502-4.00585-.2769-.45695-.5051-.80284-.6607-1.02997-.0778-.11354-.1374-.19731-.1757-.25035l-.0412-.05636-.007-.00947c-.5212-.68721-.3876-1.66765.2994-2.18933z"/><path d="m23.6667 4.37325c-1.2444-.94495-1.2448-.94447-1.2451-.94396l-.0009.00117-.0022.00292-.0061.00812-.0189.02531c-.0155.0209-.0367.04981-.0634.08663-.0532.07362-.1279.17889-.221.31482-.1862.2718-.4462.66657-.7553 1.17654-.6177 1.01943-1.4333 2.50252-2.2467 4.387-1.6256 3.7663-3.2529 9.1611-3.2529 15.6719 0 6.5109 1.6273 11.9057 3.2529 15.6719.8134 1.8845 1.629 3.3676 2.2467 4.387.3091.51.5691.9048.7553 1.1766.0931.1359.1678.2412.221.3148.0267.0368.0479.0657.0634.0866l.0188.0253.0062.0082.0022.0029.0009.0011c.0003.0006.0007.001 1.2451-.9439l-1.2444.9449c.5219.6873 1.5021.8213 2.1893.2995.687-.5217.8212-1.5014.3001-2.1886l-.0077-.0102-.0412-.0564c-.0383-.053-.0979-.1368-.1756-.2503-.1556-.2272-.3839-.5731-.6608-1.03-.5541-.9144-1.301-2.2702-2.0501-4.0058-1.4995-3.474-2.9971-8.4444-2.9971-14.4336 0-5.9891 1.4976-10.9595 2.9971-14.4335.7491-1.73567 1.496-3.09144 2.0501-4.00585.2769-.45695.5052-.80284.6608-1.02997.0777-.11354.1373-.19731.1756-.25035l.0412-.05636.0077-.01027z"/><path d="m4.66593 32.3955c0-.8629.69956-1.5625 1.5625-1.5625h19.52167c.8629 0 1.5625.6996 1.5625 1.5625 0 .863-.6996 1.5625-1.5625 1.5625h-19.52167c-.86294 0-1.5625-.6995-1.5625-1.5625z"/><path d="m4.66593 17.8122c0-.863.69956-1.5625 1.5625-1.5625h39.04327c.863 0 1.5625.6995 1.5625 1.5625 0 .8629-.6995 1.5625-1.5625 1.5625h-39.04327c-.86294 0-1.5625-.6996-1.5625-1.5625z"/><path d="m33.1715 29.308c.883-.6183 2.0049-.5728 2.8994-.0225l11.0788 6.8153c1.0167.6255 1.5204 1.7142 1.4786 2.7338-.0433 1.0556-.7424 2.2758-2.2154 2.4428l-4.5029.5104-2.0198 4.0568c-.6607 1.3271-2.0464 1.5666-3.0532 1.2463-.9724-.3094-1.8232-1.1551-2.0632-2.3244l-2.6151-12.7417c-.2112-1.0287.1298-2.0985 1.0128-2.7168z"/></g></svg>',
  google: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 12h-9" /></svg>',
  instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" stroke="none"/></svg>',
  // La sessione del QR sul tavolo (`iconaDiResa`): un tavolo, non il globo.
  tavolo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6.5" width="20" height="3.5" rx="1"/><path d="M5 10v9M19 10v9M5 14.5h14"/></svg>',
};
export const SRC_TITRE: Record<string, string> = {
  walkin: tr("res.walkin"),
  phone: tr("res.srcPhone"),
  web: tr("res.srcWeb"),
  google: tr("res.srcGoogle"),
  instagram: tr("res.srcInstagram"),
  qr: tr("res.srcQr"),
};
/** Il nome del canale, per il `title` dell'icona: al tavolo «Commande à
 *  table», non «Depuis le site (QR)». Gia' sicuro per l'HTML. */
export function titoloSorgente(r: { source?: string | null; phone?: string | null }): string {
  if (iconaDiResa(r) === "tavolo") return esc(tr("ord.atTable"));
  return esc((r.source && SRC_TITRE[r.source]) || "");
}

// Icone della riga di testa del modale dettagli: una davanti a ogni
// informazione (data, ora, coperti, tavoli, section).
export const ICO_DT_CAL =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="17" rx="2"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/></svg>';
export const ICO_DT_ORA =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.2 2"/></svg>';
export const ICO_DT_PERS = ICONA_PERSONE;
export const ICO_DT_ZONE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21.5s7-5.6 7-11.1a7 7 0 1 0-14 0c0 5.5 7 11.1 7 11.1z"/><circle cx="12" cy="10.2" r="2.5"/></svg>';
export const ICO_DT_TAV = ICONA_TAVOLO;

export const ICO_TEL =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" /></svg>';
export const ICO_MAIL =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" /><polyline points="22,6 12,13 2,6" /></svg>';

/** Il cestino, coi tratti delle card (`.k-ico`). */
export const ICO_TRASH =
  '<svg class="k-ico" viewBox="0 0 24 24" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></svg>';
