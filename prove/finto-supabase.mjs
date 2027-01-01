/**
 * IL FINTO SUPABASE DELLE PROVE (1/1/2027).
 *
 * Un Postgres VERO in memoria (PGlite) con lo schema vero del motore
 * (`supabase/TUTTO.sql`), e davanti un piccolo traduttore che parla come
 * PostgREST e come l'Auth di Supabase, per quello che il motore usa. Cosi' le
 * prove girano sulle pagine e sulle API vere — colonne, valori di partenza e
 * vincoli compresi — senza toccare nessun database.
 *
 * Ci passano anche Stripe e Resend (`senza-rete.mjs` li devia qui): i
 * rimborsi e le email non partono, restano scritti in `uscite`.
 */
import { createServer } from "node:http";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { readFileSync } from "node:fs";

const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const id = (nome) => `"${String(nome).replace(/"/g, '""')}"`;
const lit = (v) => `'${String(v).replace(/'/g, "''")}'`;

/* Quello che Supabase ha di suo e lo schema del motore da' per scontato. */
const ATTORNO = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema storage; create schema cron; create schema extensions; create schema net;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_app_meta_data jsonb, raw_user_meta_data jsonb);
create function auth.role() returns text language sql as $$ select 'service_role'::text $$;
create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
`;

/* ---------- da PostgREST a SQL ---------- */

/** Spezza sulle virgole, non dentro parentesi, graffe o virgolette. */
function pezzi(s) {
  const out = []; let liv = 0, q = false, cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === "\\") cur += s[++i] ?? ""; else if (c === '"') q = false; continue; }
    if (c === '"') q = true;
    else if ("({[".includes(c)) liv++;
    else if (")}]".includes(c)) liv--;
    if (c === "," && liv === 0) { out.push(cur); cur = ""; } else cur += c;
  }
  if (cur) out.push(cur);
  return out;
}
const nudo = (s) => (/^".*"$/s.test(s) ? s.slice(1, -1).replace(/\\(.)/g, "$1") : s);

/** `colonna`, `colonna->>chiave`, `colonna->chiave`. */
function colonna(s, t) {
  const m = /^([^-]+)((?:->>?[^-]+)*)$/.exec(s);
  const base = `${t}${id(m ? m[1] : s)}`;
  if (!m?.[2]) return base;
  return base + m[2].replace(/(->>?)([^-]+)/g, (_, op, k) => `${op}${/^\d+$/.test(k) ? k : lit(k)}`);
}

const OP = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=", cs: "@>", cd: "<@", ov: "&&", match: "~", imatch: "~*" };
function condizione(col, espr, t) {
  const c = colonna(col, t);
  if (espr.startsWith("not.")) return `not (${condizione(col, espr.slice(4), t)})`;
  const i = espr.indexOf("."); const op = espr.slice(0, i); const v = espr.slice(i + 1);
  if (op === "is") return `${c} is ${/^(null|true|false|unknown)$/i.test(v) ? v : "null"}`;
  if (op === "in") {
    const lista = pezzi(v.replace(/^\(|\)$/g, "")).map((x) => lit(nudo(x)));
    return lista.length ? `${c} in (${lista.join(",")})` : "false";
  }
  if (op === "like" || op === "ilike") return `${c} ${op} ${lit(nudo(v).replace(/\*/g, "%"))}`;
  if (OP[op]) return `${c} ${OP[op]} ${lit(nudo(v))}`;
  throw Object.assign(new Error(`finto-supabase: operatore «${op}» non previsto (${col}=${espr})`), { code: "PROVA" });
}
/** `or=(a.eq.1,and(b.gt.2,c.is.null))` */
function gruppo(tipo, dentro, t) {
  const parti = pezzi(dentro).map((p) => {
    const g = /^(not\.)?(and|or)\((.*)\)$/s.exec(p);
    if (g) return `${g[1] ? "not " : ""}${gruppo(g[2], g[3], t)}`;
    const i = p.indexOf(".");
    return condizione(nudo(p.slice(0, i)), p.slice(i + 1), t);
  });
  return `(${parti.join(tipo === "or" ? " or " : " and ")})`;
}

const RISERVATI = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
function dove(par, t = "t.") {
  const c = [];
  for (const [k, v] of par) {
    if (RISERVATI.has(k)) continue;
    const g = /^(not\.)?(and|or)$/.exec(k);
    c.push(g ? `${g[1] ? "not " : ""}${gruppo(g[2], v.replace(/^\(|\)$/g, ""), t)}` : condizione(k, v, t));
  }
  return c.length ? ` where ${c.join(" and ")}` : "";
}
function campi(sel, t = "t.") {
  if (!sel || sel === "*") return `${t}*`;
  return pezzi(sel.replace(/\s+/g, "")).map((s) => {
    if (s === "*") return `${t}*`;
    if (s.includes("(")) throw Object.assign(new Error(`finto-supabase: join «${s}» non previsto`), { code: "PROVA" });
    const [a, b] = s.includes(":") && !s.includes("::") ? s.split(":") : [null, s];
    const [nome, cast] = b.split("::");
    return `${colonna(nome, t)}${cast ? `::${cast}` : ""}${a ? ` as ${id(a)}` : ""}`;
  }).join(", ");
}
function ordine(o, t = "t.") {
  if (!o) return "";
  return " order by " + pezzi(o).map((p) => {
    const [c, ...m] = p.split(".");
    return `${colonna(c, t)}${m.includes("desc") ? " desc" : ""}${m.includes("nullsfirst") ? " nulls first" : m.includes("nullslast") ? " nulls last" : ""}`;
  }).join(", ");
}

const STATI = { "42P01": 404, "42703": 400, "23505": 409, "23503": 409, "23502": 400, "42883": 404 };

/** Avvia il finto Supabase. Rende il database e quello che e' uscito. */
export async function avviaSupabase({ porta, schema }) {
  const { PGlite } = await import(process.env.PROVA_PGLITE);
  const db = new PGlite();
  await db.exec(ATTORNO);
  // `pgcrypto` serve solo per gen_random_uuid, che Postgres ha gia' di suo.
  await db.exec(readFileSync(schema, "utf8").replace(/create extension[^;]*;/gi, ""));
  const tabelle = new Set((await db.query("select table_name n from information_schema.tables where table_schema = 'public'")).rows.map((r) => r.n));

  const url = `http://127.0.0.1:${porta}`;
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "prova", alg: "ES256", use: "sig" };
  const utenti = new Map();
  const rifiuti = new Map(); // le domande che il database ha rifiutato, contate
  const uscite = []; // { verso: "stripe" | "resend", via, corpo }

  /** La sessione di un utente: la stessa forma che rende Supabase al login. */
  function sessione(email) {
    const u = utenti.get(email);
    const ora = Math.floor(Date.now() / 1000);
    const corpo = `${b64({ alg: "ES256", typ: "JWT", kid: "prova" })}.${b64({
      iss: `${url}/auth/v1`, sub: u.id, aud: "authenticated", role: "authenticated", email, iat: ora, exp: ora + 36000,
      app_metadata: u.app_metadata, user_metadata: u.user_metadata,
    })}`;
    const firma = sign("sha256", Buffer.from(corpo), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url");
    return { access_token: `${corpo}.${firma}`, token_type: "bearer", expires_in: 36000, expires_at: ora + 36000, refresh_token: `r-${email}`, user: { ...u, password: undefined } };
  }
  function creaUtente(email, password, app_metadata, user_metadata = {}) {
    utenti.set(email, { id: randomUUID(), aud: "authenticated", role: "authenticated", email, password, app_metadata, user_metadata, created_at: new Date().toISOString() });
  }

  async function rest(req, res, u, corpo) {
    const nome = decodeURIComponent(u.pathname.slice("/rest/v1/".length));
    const par = [...u.searchParams];
    const prefer = String(req.headers.prefer ?? "");
    const uno = String(req.headers.accept ?? "").includes("vnd.pgrst.object");
    const manda = (stato, testo, h = {}) => { res.writeHead(stato, { "Content-Type": "application/json", ...h }); res.end(req.method === "HEAD" ? undefined : testo); };
    // ⚠️ `riga_`, non una lettera: `restaurant_tables` ha una colonna `x`.
    const righe = async (sql) => (await db.query(`select coalesce(json_agg(riga_), '[]')::text j, count(*)::int n from (${sql}) riga_`)).rows[0];

    if (nome.startsWith("rpc/")) {
      const arg = corpo ? JSON.parse(corpo) : {};
      const a = Object.entries(arg).map(([k, v]) => `${id(k)} => ${v === null ? "null" : lit(typeof v === "object" ? JSON.stringify(v) : v)}`).join(", ");
      const r = await db.query(`select to_json(f)::text j from public.${id(nome.slice(4))}(${a}) f`);
      return manda(200, r.rows.length === 1 ? r.rows[0].j ?? "null" : `[${r.rows.map((x) => x.j).join(",")}]`);
    }
    if (!tabelle.has(nome)) return manda(404, JSON.stringify({ code: "PGRST205", message: `Could not find the table 'public.${nome}' in the schema cache`, details: null, hint: null }));
    const tab = `public.${id(nome)}`;
    const sel = u.searchParams.get("select") ?? "*";
    const esito = (r, stato, h) => {
      if (!uno) return manda(stato, r.j, h);
      if (r.n !== 1) return manda(406, JSON.stringify({ code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: `The result contains ${r.n} rows`, hint: null }));
      return manda(stato, JSON.stringify(JSON.parse(r.j)[0]), h);
    };

    if (req.method === "GET" || req.method === "HEAD") {
      const lim = u.searchParams.get("limit"), off = u.searchParams.get("offset");
      const r = await righe(`select ${campi(sel)} from ${tab} t${dove(par)}${ordine(u.searchParams.get("order"))}${lim ? ` limit ${Number(lim)}` : ""}${off ? ` offset ${Number(off)}` : ""}`);
      const tot = prefer.includes("count=") ? (await db.query(`select count(*)::int n from ${tab} t${dove(par)}`)).rows[0].n : "*";
      const da = Number(off ?? 0);
      return esito(r, 200, { "Content-Range": r.n ? `${da}-${da + r.n - 1}/${tot}` : `*/${tot}` });
    }

    const torna = prefer.includes("return=representation");
    let scrivi;
    if (req.method === "POST") {
      const dati = JSON.parse(corpo); const lista = Array.isArray(dati) ? dati : [dati];
      const col = [...new Set(lista.flatMap((r) => Object.keys(r)))];
      const conf = u.searchParams.get("on_conflict");
      let su = "";
      if (prefer.includes("resolution=")) {
        const chiavi = conf ? conf.split(",") : (await db.query(`select a.attname n from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = ${lit(tab)}::regclass and i.indisprimary`)).rows.map((r) => r.n);
        const resto = col.filter((c) => !chiavi.includes(c));
        su = ` on conflict (${chiavi.map(id).join(",")}) do ${prefer.includes("ignore-duplicates") || !resto.length ? "nothing" : `update set ${resto.map((c) => `${id(c)} = excluded.${id(c)}`).join(", ")}`}`;
      }
      scrivi = col.length
        ? `insert into ${tab} as t (${col.map(id).join(",")}) select ${col.map(id).join(",")} from json_populate_recordset(null::${tab}, ${lit(JSON.stringify(lista))}::json)${su} returning ${campi(sel)}`
        : `insert into ${tab} as t default values returning ${campi(sel)}`;
    } else if (req.method === "PATCH") {
      const dati = JSON.parse(corpo); const col = Object.keys(dati);
      scrivi = `update ${tab} t set ${col.map((c) => `${id(c)} = p.${id(c)}`).join(", ")} from json_populate_record(null::${tab}, ${lit(JSON.stringify(dati))}::json) p${dove(par)} returning ${campi(sel)}`;
    } else {
      scrivi = `delete from ${tab} t${dove(par)} returning ${campi(sel)}`;
    }
    const r = (await db.query(`with riga_ as (${scrivi}) select coalesce(json_agg(riga_), '[]')::text j, count(*)::int n from riga_`)).rows[0];
    if (!torna) return manda(req.method === "POST" ? 201 : 204, "");
    return esito(r, req.method === "POST" ? 201 : 200, { "Content-Range": `*/${r.n}` });
  }

  function auth(req, res, u, corpo) {
    const J = (x, s = 200) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(x)); };
    const via = u.pathname.slice("/auth/v1".length);
    if (via === "/.well-known/jwks.json") return J({ keys: [jwk] });
    if (via === "/token") {
      const c = JSON.parse(corpo || "{}");
      const email = u.searchParams.get("grant_type") === "password" ? String(c.email ?? "").toLowerCase() : String(c.refresh_token ?? "").slice(2);
      const ut = utenti.get(email);
      if (!ut || (c.password !== undefined && c.password !== ut.password)) return J({ code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
      return J(sessione(email));
    }
    if (via === "/user") {
      try {
        const p = JSON.parse(Buffer.from(String(req.headers.authorization ?? "").split(".")[1], "base64url").toString());
        const ut = utenti.get(p.email);
        if (ut) return J({ ...ut, password: undefined });
      } catch { /* token non leggibile */ }
      return J({ code: 401, msg: "invalid JWT" }, 401);
    }
    if (via === "/admin/users") return J({ users: [...utenti.values()].map((x) => ({ ...x, password: undefined })), aud: "authenticated" });
    if (via === "/logout") { res.writeHead(204); return res.end(); }
    return J({});
  }

  /** Stripe: quel che basta per un link di pagamento e un rimborso. */
  function stripe(req, res, u, corpo) {
    const c = Object.fromEntries(new URLSearchParams(corpo));
    if (req.method !== "GET") uscite.push({ verso: "stripe", via: u.pathname, corpo: c });
    const J = (x) => { res.writeHead(200, { "Content-Type": "application/json", "request-id": "req_prova" }); res.end(JSON.stringify(x)); };
    if (u.pathname.startsWith("/v1/refunds")) return J({ id: `re_${uscite.length}`, object: "refund", amount: Number(c.amount ?? 0), status: "succeeded", payment_intent: c.payment_intent ?? null });
    if (u.pathname.startsWith("/v1/checkout/sessions")) {
      const suo = u.pathname.split("/")[4];
      return J({ id: suo || `cs_prova_${uscite.length}`, object: "checkout.session", url: `http://127.0.0.1:${porta}/paga`, status: suo ? "complete" : "open", payment_status: suo ? "paid" : "unpaid", payment_intent: suo ? "pi_prova" : null });
    }
    if (u.pathname.startsWith("/v1/payment_intents")) return J({ id: "pi_prova", object: "payment_intent", status: "succeeded", amount: 100000, amount_received: 100000, latest_charge: "ch_prova" });
    return J({ id: "x_prova", object: "list", data: [], has_more: false });
  }

  const server = createServer((req, res) => {
    const u = new URL(req.url, url);
    res.setHeader("Access-Control-Allow-Origin", req.headers.origin ?? "*");
    res.setHeader("Access-Control-Allow-Headers", req.headers["access-control-request-headers"] ?? "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,HEAD");
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    const parti = [];
    req.on("data", (d) => parti.push(d));
    req.on("end", async () => {
      const corpo = Buffer.concat(parti).toString();
      try {
        const verso = req.headers["x-prova-verso"];
        if (verso === "stripe") return stripe(req, res, u, corpo);
        if (verso === "resend") {
          let c = {}; try { c = JSON.parse(corpo); } catch { /* vuoto */ }
          uscite.push({ verso: "resend", via: u.pathname, corpo: c });
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ id: randomUUID() }));
        }
        if (u.pathname.startsWith("/rest/v1/")) return await rest(req, res, u, corpo);
        if (u.pathname.startsWith("/auth/v1/")) return auth(req, res, u, corpo);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(/\/object\/list\/|\/storage\/v1\/bucket$/.test(u.pathname) ? "[]" : "{}");
      } catch (e) {
        if (e.code === "PROVA") uscite.push({ verso: "buco", via: e.message });
        else { const k = `${req.method} ${u.pathname.slice(9)}: ${e.message}`; rifiuti.set(k, (rifiuti.get(k) ?? 0) + 1); }
        res.writeHead(STATI[e.code] ?? 400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ code: e.code ?? "XX000", message: e.message, details: e.detail ?? null, hint: e.hint ?? null }));
      }
    });
  });
  await new Promise((ok, ko) => { server.once("error", ko); server.listen(porta, "127.0.0.1", ok); });

  return {
    url, uscite, rifiuti, creaUtente, sessione,
    /** Una domanda al database, in SQL. Le date escono come stringhe. */
    sql: async (q) => JSON.parse((await db.query(`select coalesce(json_agg(riga_), '[]')::text j from (${q}) riga_`)).rows[0].j),
    esegui: (q) => db.exec(q),
    chiudi: () => { server.closeAllConnections(); server.close(); return db.close(); },
  };
}
