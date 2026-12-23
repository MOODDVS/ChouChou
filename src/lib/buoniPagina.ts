/**
 * LA PAGINA DEL BUONO REGALO: si vede, dice «chiuso» o sparisce
 * (23/12/2026). Le regole sono in `buoniPaginaRegole.ts`; qui si leggono i
 * dati. Lo chiede il middleware per `/bon-cadeau`, `/gift-card`, `/bon`.
 *
 * ⚠️ Nel dubbio la pagina RESTA: se il database non risponde lo stato e'
 * «chiuso», mai «sparita» (un buono valido deve sempre trovare il saldo).
 * Cache di 60 s per sede: accendere la vendita nell'admin si vede entro un
 * minuto.
 */
import { supabaseAdmin } from "./db";
import { ambitoPubblicoChiesto, pagamentoOnlineAttivo } from "./admin/sede";
import { leggiVendita } from "./buoniOnline";
import { venditaAperta } from "./buoniVendita";
import { giornoLocale } from "./buoniRegole";
import { fusoDi } from "./fuso";
import { decidiPaginaBuono, unAnnoPrima, type StatoPaginaBuono } from "./buoniPaginaRegole";

const DURATA = 60_000;
const cache = new Map<string, { stato: StatoPaginaBuono; fino: number }>();

/** C'e' almeno una riga? (`limit 1`: basta sapere se esiste). */
async function esiste(q: PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<boolean> {
  const { data, error } = await q;
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

export async function statoPaginaBuono(request: Request): Promise<StatoPaginaBuono> {
  const ambito = await ambitoPubblicoChiesto(request);
  const chiave = JSON.stringify(ambito);
  const c = cache.get(chiave);
  if (c && c.fino > Date.now()) return c.stato;

  let stato: StatoPaginaBuono = "chiuso";
  try {
    let stripeOk = false;
    try { stripeOk = await pagamentoOnlineAttivo(ambito); } catch { /* resta chiusa */ }
    const aperta = venditaAperta(await leggiVendita()) && stripeOk;
    if (aperta) {
      stato = "modulo";
    } else {
      const adesso = new Date();
      const recenti = await esiste(
        supabaseAdmin.from("gift_cards").select("id").eq("paid", true)
          .gte("created_at", unAnnoPrima(adesso)).limit(1),
      );
      let oggi = adesso.toISOString().slice(0, 10);
      try { oggi = giornoLocale(adesso.toISOString(), await fusoDi(ambito)) || oggi; } catch { /* UTC */ }
      const attivi = recenti || await esiste(
        supabaseAdmin.from("gift_cards").select("id").eq("paid", true).eq("active", true)
          .gt("balance_cents", 0).or(`expires_at.is.null,expires_at.gte.${oggi}`).limit(1),
      );
      stato = decidiPaginaBuono({ aperta, attivi, recenti });
    }
  } catch (e) {
    console.error("[bon] stato della pagina:", (e as Error)?.message ?? e);
    stato = "chiuso";
  }
  cache.set(chiave, { stato, fino: Date.now() + DURATA });
  return stato;
}
