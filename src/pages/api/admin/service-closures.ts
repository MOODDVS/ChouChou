import type { APIRoute } from "astro";
import { msg } from "../../../lib/admin/msgApi";
import { json } from "../../../lib/rispostaJson";
import { verificaStaff, nonAutorizzato } from "../../../lib/admin/adminAuth";
import {
  ambitoDiRichiesta, leggi, salva, inserisci, cancella, leggiConfig, scriviConfig, type Ambito,
} from "../../../lib/admin/sede";
import { fusoDi } from "../../../lib/fuso";
import { scadeOrariRitiro } from "../../../lib/schedule";
import { normalizzaFascia, siSovrappongono, oraDi, minutiDi } from "../../../lib/fasceChiuse";

export const prerender = false;



// Chiusure di servizio per giorno (admin Réservations).
// GET    ?date=YYYY-MM-DD                → { closures: [{ service_key, reason }], permanent: [key…] }
// GET    ?future=1                       → { closures: [{ date, service_key, reason }] } da oggi in poi
// POST   { date, service_key, reason }   → chiude (upsert; reason: full | closed)
// POST   { permanent_key, closed }       → chiude/riapre FINO A RIAPERTURA MANUALE
//                                          (app_config service_closures_permanent)
// DELETE ?date=&service_key=             → riapre

const K_PERM = "service_closures_permanent";

/** Lista dei service chiusi «jusqu'à réouverture» (mai bloccante).
 *  E' configurazione, quindi vive nei due strati come tutto il resto: un
 *  punto puo' tenere chiusa la sera senza chiuderla agli altri. */
async function leggiPermanenti(ambito: Ambito): Promise<string[]> {
  try {
    const { valori } = await leggiConfig(ambito, [K_PERM]);
    const arr = JSON.parse(String(valori.get(K_PERM) || "[]"));
    return Array.isArray(arr) ? arr.map(String).filter((k) => RE_KEY.test(k)) : [];
  } catch { return []; }
}

const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Le fasce orarie chiuse (#105) come le vede l'admin. "HH:MM:SS" di
 *  Postgres → "HH:MM". Tabella assente: lista vuota, mai un errore. */
type RigaFascia = { id: string; date: string; service_key: string; start_time: string; end_time: string; reason: string; pickup: boolean };
const fasciaPerAdmin = (r: RigaFascia) => ({
  id: r.id,
  date: r.date,
  service_key: r.service_key,
  from: oraDi(minutiDi(r.start_time)),
  to: oraDi(minutiDi(r.end_time)),
  reason: r.reason === "closed" ? "closed" : "full",
  pickup: r.pickup !== false,
});
const CAMPI_FASCIA = "id, date, service_key, start_time, end_time, reason, pickup";
const RE_KEY = /^[a-z_]{1,30}$/;


export const GET: APIRoute = async ({ request, url }) => {
  const staff = await verificaStaff(request);
  if (!staff) return nonAutorizzato();

  const ambito = await ambitoDiRichiesta(request, staff);

  // Tutte le chiusure da oggi in poi (fuso del ristorante)
  if (url.searchParams.get("future") === "1") {
    // Il fuso si legge con l'ambito, non da una copia locale: era la terza
    // lettura a mano della stessa chiave, e dal 21/09 e' anche di QUESTA sede.
    const tz = await fusoDi(ambito);
    const oggi = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
    // Storico limitato a 90 giorni: le chiusure più vecchie si eliminano da
    // sole — ma solo quelle di QUESTA sede, o si farebbe pulizia in casa
    // d'altri senza che nessuno l'abbia chiesto.
    try {
      const limite = new Date(Date.parse(oggi) - 90 * 86400000).toISOString().slice(0, 10);
      await cancella("service_closures", ambito).lt("date", limite);
    } catch { /* mai bloccante */ }
    const { data, error } = await leggi("service_closures", ambito, "date, service_key, reason")
      .gte("date", oggi)
      .order("date", { ascending: true });
    let ranges: ReturnType<typeof fasciaPerAdmin>[] = [];
    try {
      try {
        const limite = new Date(Date.parse(oggi) - 90 * 86400000).toISOString().slice(0, 10);
        await cancella("service_closure_ranges", ambito).lt("date", limite);
      } catch { /* mai bloccante */ }
      const rq = await leggi("service_closure_ranges", ambito, CAMPI_FASCIA)
        .gte("date", oggi)
        .order("date", { ascending: true })
        .order("start_time", { ascending: true });
      if (!rq.error) ranges = ((rq.data ?? []) as RigaFascia[]).map(fasciaPerAdmin);
    } catch { /* #105 non lanciata */ }
    if (error) return json({ closures: [], ranges, missing: true });
    return json({ closures: data ?? [], ranges });
  }

  const date = url.searchParams.get("date") ?? "";
  if (!RE_DATA.test(date)) return json({ error: await msg("err.date") }, 400);

  const permanent = await leggiPermanenti(ambito);
  let ranges: ReturnType<typeof fasciaPerAdmin>[] = [];
  let rangesMissing = false;
  try {
    const rq = await leggi("service_closure_ranges", ambito, CAMPI_FASCIA)
      .eq("date", date)
      .order("start_time", { ascending: true });
    if (rq.error) rangesMissing = true;
    else ranges = ((rq.data ?? []) as RigaFascia[]).map(fasciaPerAdmin);
  } catch { rangesMissing = true; }
  const { data, error } = await leggi("service_closures", ambito, "service_key, reason")
    .eq("date", date);
  // Tabella non ancora creata (migrazione #22): nessuna chiusura, non rotta
  if (error) return json({ closures: [], permanent, ranges, ranges_missing: rangesMissing, missing: true });
  return json({ closures: data ?? [], permanent, ranges, ranges_missing: rangesMissing });
};

export const POST: APIRoute = async ({ request }) => {
  const staff = await verificaStaff(request);
  if (!staff) return nonAutorizzato();

  let body: {
    date?: string; service_key?: string; reason?: string; permanent_key?: string; closed?: boolean;
    range?: { from?: string; to?: string; pickup?: boolean };
  };
  try {
    body = await request.json();
  } catch {
    return json({ error: await msg("err.body") }, 400);
  }

  // Chiusura PERMANENTE: { permanent_key, closed: true|false }
  if (body.permanent_key !== undefined) {
    const key = String(body.permanent_key ?? "");
    if (!RE_KEY.test(key)) return json({ error: await msg("err.service") }, 400);
    const ambitoPerm = await ambitoDiRichiesta(request, staff);
    const lista = await leggiPermanenti(ambitoPerm);
    const nuova = body.closed ? [...new Set([...lista, key])] : lista.filter((k) => k !== key);
    const err = await scriviConfig(ambitoPerm, { [K_PERM]: JSON.stringify(nuova) });
    if (err) return json({ error: await msg("err.save") }, 500);
    // Un service chiuso chiude anche il ritiro, se gli ordini seguono i service.
    scadeOrariRitiro();
    return json({ ok: true, permanent: nuova });
  }

  const date = String(body.date ?? "");
  if (!RE_DATA.test(date)) return json({ error: await msg("err.date") }, 400);
  const key = String(body.service_key ?? "");
  if (!RE_KEY.test(key)) return json({ error: await msg("err.service") }, 400);
  const reason = body.reason === "closed" ? "closed" : "full";

  // FASCIA ORARIA chiusa dentro il service (#105): { date, service_key,
  // reason, range: { from, to, pickup } }. Il service resta aperto.
  if (body.range !== undefined) {
    const f = normalizzaFascia(body.range?.from, body.range?.to);
    if (!f) return json({ error: await msg("err.rangeTimes") }, 400);
    const ambitoF = await ambitoDiRichiesta(request, staff);
    // Due fasce che si accavallano sullo stesso service non hanno senso e
    // renderebbero ambigua la ✕ che ne riapre una: si rifiuta.
    const gia = await leggi("service_closure_ranges", ambitoF, "start_time, end_time")
      .eq("date", date)
      .eq("service_key", key);
    if (gia.error) return json({ error: await msg("err.migrServiceRanges") }, 500);
    const esistenti = ((gia.data ?? []) as { start_time: string; end_time: string }[])
      .map((r) => normalizzaFascia(r.start_time, r.end_time))
      .filter((x): x is { da: string; a: string } => !!x);
    if (esistenti.some((e) => siSovrappongono(e, f))) {
      return json({ error: await msg("err.rangeOverlap") }, 409);
    }
    const ins = await inserisci("service_closure_ranges", ambitoF, {
      date, service_key: key, start_time: f.da, end_time: f.a, reason, pickup: body.range?.pickup !== false,
    }).select(CAMPI_FASCIA).single();
    if (ins.error) return json({ error: await msg("err.migrServiceRanges") }, 500);
    scadeOrariRitiro();
    return json({ ok: true, range: fasciaPerAdmin(ins.data as unknown as RigaFascia) });
  }

  const { error } = await salva(
    "service_closures",
    await ambitoDiRichiesta(request, staff),
    { date, service_key: key, reason },
    "date,service_key",
  );
  if (error) {
    return json({ error: await msg("err.migrServiceClosures") }, 500);
  }
  scadeOrariRitiro();
  return json({ ok: true });
};

export const DELETE: APIRoute = async ({ request, url }) => {
  const staff = await verificaStaff(request);
  if (!staff) return nonAutorizzato();

  // Riapre UNA fascia oraria (#105). Il filtro di sede di `cancella` fa si'
  // che l'id di una fascia di un'altra sede non tocchi niente.
  const rangeId = url.searchParams.get("range_id");
  if (rangeId !== null) {
    if (!RE_UUID.test(rangeId)) return json({ error: await msg("err.body") }, 400);
    const { error } = await cancella("service_closure_ranges", await ambitoDiRichiesta(request, staff)).eq("id", rangeId);
    if (error) return json({ error: await msg("err.delete") }, 500);
    scadeOrariRitiro();
    return json({ ok: true });
  }

  const date = url.searchParams.get("date") ?? "";
  if (!RE_DATA.test(date)) return json({ error: await msg("err.date") }, 400);
  const key = url.searchParams.get("service_key") ?? "";
  if (!RE_KEY.test(key)) return json({ error: await msg("err.service") }, 400);

  const { error } = await cancella("service_closures", await ambitoDiRichiesta(request, staff))
    .eq("date", date)
    .eq("service_key", key);
  if (error) return json({ error: await msg("err.delete") }, 500);
  scadeOrariRitiro();
  return json({ ok: true });
};
