/**
 * GLI ORDINI ONLINE SONO ACCESI? (30/12/2026) — `orders_online`, per sede.
 *
 *  - `ordiniOnlineDi(ambito)`: senza cache, per il checkout (un ordine che
 *    passa dopo lo spegnimento e' un ordine che nessuno aspetta).
 *  - `ordiniOnlineSulSito(request)`: con 60 s di cache, per il middleware e
 *    per i link «Commander» dei siti: spegnere nell'admin si vede entro un
 *    minuto.
 *
 * ⚠️ Nel dubbio gli ordini RESTANO: database muto = acceso, come e' sempre
 * stato. Spegnere la vendita di nove siti per un'interruzione di Supabase
 * sarebbe il guasto peggiore.
 */
import { ambitoPubblicoChiesto, leggiConfig } from "./admin/sede";
import { acceso } from "./ordiniRegole";
import type { Ambito } from "./admin/sedeRegole";

export async function ordiniOnlineDi(ambito: Ambito): Promise<boolean> {
  try {
    const { valori } = await leggiConfig(ambito, ["orders_online"]);
    return acceso(valori.get("orders_online"), "orders_online");
  } catch {
    return true;
  }
}

const DURATA = 60_000;
const cache = new Map<string, { si: boolean; fino: number }>();

export async function ordiniOnlineSulSito(request: Request): Promise<boolean> {
  try {
    const ambito = await ambitoPubblicoChiesto(request);
    const chiave = JSON.stringify(ambito);
    const c = cache.get(chiave);
    if (c && c.fino > Date.now()) return c.si;
    const si = await ordiniOnlineDi(ambito);
    cache.set(chiave, { si, fino: Date.now() + DURATA });
    return si;
  } catch {
    return true;
  }
}
