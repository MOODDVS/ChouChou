/**
 * L'ASPORTO DAL PALMARE (Enzo, 28/11/2026) — /admin/salle/asporto.
 *
 * Il cameriere al banco (o al telefono) prende un ordine da portare via:
 *   - nome obbligatorio, telefono facoltativo (per richiamarlo), niente email;
 *   - l'ora di ritiro fra quelle di OGGI (gli stessi orari del sito:
 *     `configRitiro` + `calcolaSlotGiorno`, col tempo di preparazione);
 *   - il pagamento si sceglie: di base «da incassare al ritiro» (`pending` +
 *     `onsite`, come «Payer au comptoir»), oppure incassato subito in
 *     contanti o carta (`paid`).
 * Il ticket esce SUBITO in cucina (mai l'attesa dell'apertura #101: l'ordine
 * lo prende lo staff dentro il locale), parte l'email alla cucina come per
 * l'ordine manuale di Commandes, e
 * RestoHub suona da solo (l'ordine entra in `recent_paid`).
 *
 * La pagina mostra TUTTI gli asporti di oggi: quelli del palmare e quelli
 * arrivati dal sito (`asportiDiOggi`).
 *
 * ⚠️ Prezzi, formati e disponibilita' SEMPRE dal database (`righeOrdine.ts`,
 * gli stessi dell'ordine manuale e del palmare in sala).
 */
import { DateTime } from "luxon";
import { leggi, inserisci, aggiorna, cancella, pagamentoOnlineAttivo, type Ambito } from "./sede";
import { creaCheckoutSession, stripeDi } from "../stripe";
import { qrSvg } from "../qrSvg";
import { idSessioneStripe } from "../esitoTavoloRegole";
import { CLIENT } from "../../config/client";
import { fusoDi } from "../fuso";
import { configRitiro } from "../schedule";
import { calcolaSlotGiorno } from "../slots";
import { piattiPerOrdine, rigaOrdine, piattoSenzaCifra } from "./righeOrdine";
import { prezziRiga } from "./modificaOrdineRegole";
import { accodaTicket } from "../stampaCoda";
import { inviaNotifiche } from "../notifications";
import { normalizzaNome } from "../normalizzaNome";
import { PAGAMENTI_ASPORTO, statoAsporto, type PagamentoAsporto } from "./asportoRegole";

/** Al massimo cosi' tante righe: un palmare non manda un menu intero. */
const MAX_RIGHE = 60;

/** Gli orari di ritiro ancora possibili OGGI, in ordine. `[]` = per oggi e' finita. */
export async function orariAsportoOggi(ambito: Ambito): Promise<string[]> {
  try {
    const fuso = await fusoDi(ambito);
    const ora = DateTime.now().setZone(fuso);
    const cfg = await configRitiro(ora, ambito);
    if (!cfg) return [];
    const { lunch, dinner } = calcolaSlotGiorno(ora, cfg, fuso);
    return [...new Set([...lunch, ...dinner])].sort();
  } catch {
    return [];
  }
}

export type EsitoAsporto =
  | { ok: true; id: string; qr?: { svg: string; totale_cents: number } }
  | { ok: false; errore: "vuoto" | "nome" | "orario" | "piatto" | "formato" | "menu" | "salvataggio" | "qr_spento" | "stripe" };

export async function creaAsporto(opz: {
  ambito: Ambito;
  righe: unknown;
  nome: unknown;
  telefono: unknown;
  orario: unknown;
  pagamento: unknown;
  /** Chi l'ha preso: il dipendente del Team, o il nome dell'utente (#90). */
  cameriere: string;
  cameriereId?: string | null;
  /** L'indirizzo pubblico del sito: serve solo al QR (dove torna il telefono
   *  del cliente dopo aver pagato). */
  base?: string;
}): Promise<EsitoAsporto> {
  const { ambito } = opz;
  const righe = (Array.isArray(opz.righe) ? opz.righe : []).slice(0, MAX_RIGHE) as {
    id?: unknown; qty?: unknown; variant?: unknown; note?: unknown; extra?: unknown; offerto?: unknown;
  }[];
  if (!righe.length) return { ok: false, errore: "vuoto" };
  const nome = normalizzaNome(opz.nome).slice(0, 60);
  if (nome.length < 1) return { ok: false, errore: "nome" };
  const telefono = String(opz.telefono ?? "").replace(/[^\d+ ]/g, "").trim().slice(0, 30);
  const pagamento: PagamentoAsporto = (PAGAMENTI_ASPORTO as readonly string[]).includes(String(opz.pagamento))
    ? (String(opz.pagamento) as PagamentoAsporto)
    : "onsite";

  const conQr = pagamento === "qr";
  if (conQr && (!opz.base || !(await pagamentoOnlineAttivo(ambito)))) return { ok: false, errore: "qr_spento" };

  // ---- L'ora: una di quelle che il sito offrirebbe adesso, per oggi ----
  const orario = String(opz.orario ?? "");
  const fuso = await fusoDi(ambito);
  const ora = DateTime.now().setZone(fuso);
  const ids = [...new Set(righe.map((r) => String(r.id ?? "")))].filter(Boolean);
  const [orari, { data: piatti, error }] = await Promise.all([orariAsportoOggi(ambito), piattiPerOrdine(ids, ambito)]);
  if (!/^\d{2}:\d{2}$/.test(orario) || !orari.includes(orario)) return { ok: false, errore: "orario" };

  // ---- Le righe, coi prezzi del database ----
  if (error || !piatti) return { ok: false, errore: "menu" };
  const items: Record<string, unknown>[] = [];
  for (const r of righe) {
    const piatto = piatti.find((x) => x.id === String(r.id ?? ""));
    if (!piatto || !piatto.available || piatto.sold_out === true) return { ok: false, errore: "piatto" };
    if (piattoSenzaCifra(piatto, ambito)) return { ok: false, errore: "piatto" };
    const riga = rigaOrdine(piatto, { qty: r.qty, variant: r.variant }, "fr", ambito);
    if (!riga) return { ok: false, errore: "formato" };
    // Il supplemento del cameriere, o «Offerto» (`prezziRiga`).
    items.push({
      id: piatto.id,
      ...riga,
      ...prezziRiga(riga.price_cents, r.extra, r.offerto === true),
      notes: String(r.note ?? "").trim().slice(0, 200),
    });
  }
  const totale = items.reduce((t, i) => t + Number(i.price_cents) * Number(i.qty), 0);

  const [h, m] = orario.split(":").map((n) => parseInt(n, 10));
  const ritiro = ora.set({ hour: h, minute: m, second: 0, millisecond: 0 });
  /* ⚠️ NIENTE ATTESA DELL'APERTURA (#101), mai (Enzo, 30/11/2026: «quando
     registra l'ordine deve uscire il ticket»). L'attesa serve agli ordini
     arrivati dal sito a locale chiuso; questo l'ha preso qualcuno dello staff
     DENTRO il locale: la cucina c'e', e il ticket esce adesso. Prima, alle
     11:20 per le 12:15, aspettava l'apertura di mezzogiorno. */
  const daIncassare = pagamento === "onsite";

  const riga: Record<string, unknown> = {
    /* Col QR: `pending` + `link`, come il link di pagamento di Commandes —
       lo passa a `paid` il webhook di Stripe (`confermaOrdinePagato`), che
       ANNUNCIA l'ordine: ticket, email alla cucina, notifica. */
    status: daIncassare || conQr ? "pending" : "paid",
    source: "manual",
    service: "pickup",
    payment_method: conQr ? "link" : pagamento,
    pickup_time: ritiro.toISO(),
    customer_name: nome,
    customer_email: "",
    customer_phone: telefono || null,
    items,
    total_cents: totale,
    lang: "fr",
    taken_by_id: opz.cameriereId ?? null,
    taken_by_name: opz.cameriere || null,
  };
  /* Ogni colonna «giovane» si toglie se la sua migrazione manca: un asporto
     perso per una faccina o un'attesa sarebbe il guasto peggiore. */
  let ins = await inserisci("orders", ambito, riga).select("id, location_id").single();
  for (let giro = 0; ins.error && giro < 4; giro++) {
    const msg = String(ins.error.message ?? "");
    if (msg.includes("taken_by")) { delete riga.taken_by_id; delete riga.taken_by_name; }
    else if (msg.includes("service")) delete riga.service;
    else if (msg.includes("payment_method")) delete riga.payment_method;
    else break;
    ins = await inserisci("orders", ambito, riga).select("id, location_id").single();
  }
  if (ins.error || !ins.data) {
    console.error("[palmare] asporto fallito:", ins.error);
    return { ok: false, errore: "salvataggio" };
  }
  const ordine = ins.data as unknown as { id: string; location_id?: string | null };

  /* IL QR: la sessione Stripe, e niente ticket ne' email adesso — li fa il
     webhook quando il pagamento arriva. Sessione fallita: l'ordine si
     cancella, se no resterebbe un «in attesa» che nessuno paghera' mai. */
  if (conQr) {
    try {
      const voci = (items as unknown as { name: string; price_cents: number; qty: number }[])
        .map((i) => ({ name: String(i.name), price_cents: Number(i.price_cents), qty: Number(i.qty) }));
      const url = await creaCheckoutSession({
        ambito, voci, orderId: ordine.id, siteUrl: opz.base!, lang: "fr",
        successUrl: `${opz.base}/paiement/ok`,
        cancelUrl: `${opz.base}/paiement/ok?annule=1`,
        scadeMin: 31,
      });
      await aggiorna("orders", ambito, { stripe_session_id: url }).eq("id", ordine.id);
      return { ok: true, id: ordine.id, qr: { svg: qrSvg(url), totale_cents: totale } };
    } catch (e) {
      console.error("[palmare] asporto QR, Stripe:", String((e as Error)?.message ?? e));
      await cancella("orders", ambito).eq("id", ordine.id);
      return { ok: false, errore: "stripe" };
    }
  }

  /* Il ticket in cucina, SUBITO. Poi l'email alla cucina, come l'ordine
     manuale di Commandes; al cliente niente: non ha lasciato l'email. */
  void accodaTicket({
    id: ordine.id,
    status: String(riga.status),
    payment_method: pagamento,
    location_id: ordine.location_id ?? null,
  });
  void inviaNotifiche({
    location_id: ordine.location_id ?? null,
    numero: ordine.id.slice(0, 8),
    customer_name: nome,
    customer_email: "",
    customer_phone: telefono || null,
    pickup_time: ritiro.toISO() ?? new Date().toISOString(),
    items: items as unknown as { name: string; qty: number; price_cents: number; notes?: string }[],
    total_cents: totale,
    lang: "fr",
    da_incassare: daIncassare,
  }).catch(() => { /* l'ordine c'e': l'email e' un di piu' */ });
  return { ok: true, id: ordine.id };
}

/** Un asporto di oggi, come lo mostra la pagina del palmare. */
export interface AsportoDiOggi {
  id: string;
  numero: string;
  ora: string;
  nome: string;
  telefono: string;
  totale_cents: number;
  articoli: number;
  righe: { qty: number; nome: string; nota: string }[];
  nota: string;
  stato: ReturnType<typeof statoAsporto>;
  /** Preso dal personale (palmare o Commandes) o dal sito. */
  daSito: boolean;
  cameriere: string;
}

/**
 * TUTTI GLI ASPORTI DI OGGI: del palmare e del sito, per ora di ritiro.
 * Contano gli ordini veri: pagati, chiusi, o da incassare al ritiro. Un
 * `pending` online e' qualcuno fermo su Stripe: non e' (ancora) un ordine.
 * ⚠️ Senza la #82 (`service`) si rilegge senza: lo distingue `table_label`
 * vuota, e se manca anche quella tutti gli ordini di oggi sono asporto.
 */
export async function asportiDiOggi(ambito: Ambito): Promise<AsportoDiOggi[]> {
  try {
    const fuso = await fusoDi(ambito);
    const ora = DateTime.now().setZone(fuso);
    const da = ora.startOf("day").toUTC().toISO() as string;
    const a = ora.endOf("day").toUTC().toISO() as string;
    const BASE = "id, customer_name, customer_phone, pickup_time, status, payment_method, total_cents, items, source";
    const leggiCon = (campi: string) => leggi("orders", ambito, campi)
      .gte("pickup_time", da).lte("pickup_time", a)
      .in("status", ["paid", "done", "pending"])
      .order("pickup_time", { ascending: true })
      .limit(300);
    let r = await leggiCon(`${BASE}, service, ready_at, taken_by_name`);
    if (r.error) r = await leggiCon(`${BASE}, service`);
    if (r.error) r = await leggiCon(BASE);
    if (r.error) return [];
    const righe = (r.data ?? []) as unknown as {
      id: string; customer_name: string | null; customer_phone: string | null; pickup_time: string;
      status: string; payment_method: string | null; total_cents: number | null;
      items: { name?: string; qty?: number; notes?: string }[] | null; source: string | null;
      service?: string | null; ready_at?: string | null; taken_by_name?: string | null;
    }[];
    return righe
      .filter((o) => (o.service ?? "pickup") === "pickup")
      .filter((o) => o.status !== "pending" || o.payment_method === "onsite")
      .map((o) => {
        const voci = (o.items ?? []).filter((i) => Number(i.qty) > 0);
        const nota = (o.items ?? []).find((i) => Number(i.qty) === 0 && i.notes)?.notes ?? "";
        return {
          id: o.id,
          numero: o.id.slice(0, 4).toUpperCase(),
          ora: DateTime.fromISO(o.pickup_time).setZone(fuso).toFormat("HH:mm"),
          nome: String(o.customer_name ?? "").trim(),
          telefono: String(o.customer_phone ?? "").trim(),
          totale_cents: Number(o.total_cents) || 0,
          articoli: voci.reduce((n, i) => n + (Number(i.qty) || 0), 0),
          righe: voci.map((i) => ({ qty: Number(i.qty) || 0, nome: String(i.name ?? ""), nota: String(i.notes ?? "").trim() })),
          nota: String(nota).trim(),
          stato: statoAsporto(o),
          daSito: o.source !== "manual",
          cameriere: String(o.taken_by_name ?? "").trim(),
        };
      });
  } catch (e) {
    console.error("[palmare] asporti di oggi:", e);
    return [];
  }
}

/** A che punto e' il pagamento col QR di un asporto (il palmare chiede ogni
 *  pochi secondi). */
export async function statoQrAsporto(ambito: Ambito, id: unknown): Promise<"pagato" | "attesa" | "annullato" | "nessuno"> {
  if (!/^[0-9a-f-]{36}$/i.test(String(id ?? ""))) return "nessuno";
  const { data } = await leggi("orders", ambito, "status").eq("id", String(id)).maybeSingle();
  const s = String((data as { status?: string } | null)?.status ?? "");
  if (!s) return "nessuno";
  if (s === "paid" || s === "done") return "pagato";
  if (s === "cancelled") return "annullato";
  return "attesa";
}

/**
 * «ANNULLA» SUL QR: il cliente non paga (o si e' scelto un altro modo).
 * ⚠️ PRIMA si fa scadere la sessione Stripe, POI si annulla l'ordine. Al
 * contrario, un cliente che paga nel secondo di mezzo verserebbe dei soldi su
 * un ordine annullato. Se Stripe rifiuta perche' e' gia' pagata: «pagato».
 */
export async function annullaQrAsporto(ambito: Ambito, id: unknown): Promise<"annullato" | "pagato" | "nessuno" | "errore"> {
  if (!/^[0-9a-f-]{36}$/i.test(String(id ?? ""))) return "nessuno";
  const { data } = await leggi("orders", ambito, "id, status, payment_method, source, stripe_session_id")
    .eq("id", String(id)).maybeSingle();
  const o = data as { id: string; status: string; payment_method: string | null; source: string | null; stripe_session_id: string | null } | null;
  if (!o || o.source !== "manual" || o.payment_method !== "link") return "nessuno";
  if (o.status === "paid" || o.status === "done") return "pagato";
  if (o.status !== "pending") return "annullato";
  const sessione = idSessioneStripe(o.stripe_session_id);
  if (sessione) {
    try {
      const sp = await stripeDi(ambito);
      const s = await sp.checkout.sessions.retrieve(sessione);
      if (s.payment_status === "paid") return "pagato";
      if (s.status === "open") await sp.checkout.sessions.expire(sessione);
    } catch (e) {
      console.error("[palmare] asporto QR, scadenza:", String((e as Error)?.message ?? e));
      return "errore";
    }
  }
  const { data: fatti } = await aggiorna("orders", ambito, { status: "cancelled" })
    .eq("id", o.id).eq("status", "pending").select("id");
  return (fatti ?? []).length ? "annullato" : "pagato";
}
