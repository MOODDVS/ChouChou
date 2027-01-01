/**
 * NIENTE ESCE DI QUI (prove nel browser, 1/1/2027).
 *
 * Si carica PRIMA del server sotto prova (`node --import`). Stripe e Resend
 * vanno al finto server, che li scrive; ogni altro indirizzo fuori da questo
 * computer e' rifiutato. Anche se una chiave vera arrivasse fin qui, non
 * potrebbe muovere soldi ne' mandare email.
 */
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { syncBuiltinESMExports } from "node:module";

const PORTA = Number(process.env.PROVA_PORTA);
const QUI = new Set(["127.0.0.1", "localhost", "::1"]);
const DEVIATI = { "api.stripe.com": "stripe", "api.resend.com": "resend" };

const fetchVero = globalThis.fetch;
globalThis.fetch = async (cosa, opz) => {
  const r = new Request(cosa, opz);
  const u = new URL(r.url);
  if (QUI.has(u.hostname)) return fetchVero(r);
  const verso = DEVIATI[u.hostname];
  if (!verso) throw new TypeError(`prova: rete chiusa verso ${u.hostname}`);
  const h = new Headers(r.headers); h.set("x-prova-verso", verso);
  return fetchVero(`http://127.0.0.1:${PORTA}${u.pathname}${u.search}`, { method: r.method, headers: h, body: ["GET", "HEAD"].includes(r.method) ? undefined : await r.text() });
};

const richiestaVera = https.request;
https.request = function (...a) {
  const o = typeof a[0] === "object" && !(a[0] instanceof URL) ? a[0] : null;
  const verso = DEVIATI[o?.host ?? o?.hostname ?? ""];
  if (!verso) return richiestaVera.apply(this, a);
  const r = http.request({ ...o, host: "127.0.0.1", hostname: "127.0.0.1", port: PORTA, protocol: "http:", agent: undefined, headers: { ...o.headers, "x-prova-verso": verso } }, ...a.slice(1));
  // Stripe scrive il corpo solo dopo «secureConnect»: qui la cifratura non c'e'.
  r.on("socket", (s) => s.once("connect", () => s.emit("secureConnect")));
  return r;
};

const connetti = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) {
  const o = Array.isArray(a[0]) ? a[0][0] : a[0];
  const host = typeof o === "object" ? o?.host : typeof a[1] === "string" ? a[1] : "localhost";
  if (host && !QUI.has(host) && !o?.path) {
    process.nextTick(() => this.destroy(new Error(`prova: rete chiusa verso ${host}`)));
    return this;
  }
  return connetti.apply(this, a);
};
syncBuiltinESMExports();
