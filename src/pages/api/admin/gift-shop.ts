import type { APIRoute } from "astro";
import { msg } from "../../../lib/admin/msgApi";
import { json } from "../../../lib/rispostaJson";
import { verificaStaff, nonAutorizzato } from "../../../lib/admin/adminAuth";
import { scriviConfig, ambitoPubblico, pagamentoOnlineAttivo, SEDE_UNICA } from "../../../lib/admin/sede";
import { leggiConfigVendita } from "../../../lib/buoniVendita";
import { leggiVendita } from "../../../lib/buoniOnline";

export const prerender = false;

/**
 * Marketing → Bons cadeaux → «Vente en ligne» (17/12/2026): le regole della
 * vendita dei buoni sul sito (`/bon-cadeau`). Una chiave sola,
 * `app_config.gift_shop`, del MARCHIO: il buono si spende in ogni punto.
 *
 * GET → { config, stripe }  (`stripe` false = la pagina non puo' incassare)
 * PUT → { config }          (ripulita da `leggiConfigVendita` prima di scrivere)
 */
export const GET: APIRoute = async ({ request }) => {
  if (!(await verificaStaff(request))) return nonAutorizzato();
  let stripe = false;
  try { stripe = await pagamentoOnlineAttivo(await ambitoPubblico()); } catch { /* resta false */ }
  return json({ config: await leggiVendita(), stripe });
};

export const PUT: APIRoute = async ({ request }) => {
  if (!(await verificaStaff(request))) return nonAutorizzato();
  let body: { config?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: await msg("err.body") }, 400);
  }
  const config = leggiConfigVendita(body.config ?? {});
  // Del marchio: in `app_config`, qualunque sede sia selezionata nell'admin.
  const err = await scriviConfig(SEDE_UNICA, { gift_shop: JSON.stringify(config) });
  if (err) return json({ error: await msg("err.save") }, 500);
  return json({ ok: true, config });
};
