/**
 * IL PDF DEL BUONO REGALO — fronte e retro (17/12/2026).
 *
 * FRONTE (lingua di chi riceve): i colori del ristorante, il logo, l'importo
 * coi caratteri dei titoli, per chi e da parte di chi, il messaggio; a
 * destra il tagliando col codice, il QR (→ `/bon?c=CODICE`, la pagina del
 * saldo) e la scadenza. RETRO, sempre su fondo BIANCO (Enzo, 17/12): il
 * logo, indirizzo, contatti, orari, sito, e le condizioni del ristoratore
 * nella lingua del suo ADMIN. In piccolo il logo RestoHub, su tutti e due.
 *
 * ⚠️ IL VESTITO DI UN SITO: `public/bon/bon.json` (merge=ours, del cliente).
 *   { "colori": { "fondo", "pannello", "accento", "testo", "muto" },
 *     "logo": "/SVG/logo-oro.svg", "logoRetro": "/SVG/logo-oro.svg",
 *     "font": { "titoli": "titoli.ttf", "testo": "testo.ttf",
 *               "testoBold": "testo-bold.ttf", "corsivo": "corsivo.ttf" } }
 * Solo per il buono DA COMPILARE (`/print/bon-cadeau`, 21/12/2026):
 *   "foto": "/…/sala.webp" (sotto il colore, in multiply), "fotoColori": true,
 *   "fotoTagliando": "/…/x.webp" (leggera sotto il tagliando), "colori.tagliando"
 *   (tinta piena del tagliando), "colori.campo" (le caselle), "logoAltezza" (mm),
 *   "logoRiquadro": "#fff" (logo su una piastra), "cornice": false,
 *   "modulo": "righe" (frasi sui puntini invece di caselle), "restohub":
 *   "scuro" (il logo RestoHub scuro, per un fondo chiaro). Tutte facoltative:
 *   senza, il buono e' quello di base. Ritocchi solo di un sito: il suo
 *   `public/bon/stampa.css`, caricato dopo gli stili del motore.
 * I font stanno accanto, in `public/bon/` (TTF o OTF statici). Senza il
 * file: i colori del tema dell'admin, il logo del pannello, Helvetica e
 * Times — il buono esce lo stesso, coi colori del ristorante.
 * ⚠️ Un logo SVG si disegna (tracciati, poligoni, rettangoli, cerchi; niente
 * trasformazioni); PNG e JPG si incollano. Un logo che non si legge lascia
 * il nome del ristorante scritto.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type PDFImage, type RGB } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import qrcode from "qrcode-generator";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { euroPdf, pulisciPdf, hexPdf, inchiostroPdf } from "./pdfTesto";
import {
  TESTI_FRONTE, TESTI_RETRO, condizioniDa, sitoLeggibile, type LinguaBon,
} from "./bonPdfRegole";

export interface BuonoPdf {
  code: string;
  initial_cents: number;
  balance_cents: number;
  expires_at: string | null;
  recipient_name?: string | null;
  sender_name?: string | null;
  message?: string | null;
}

export interface RistorantePdf {
  nome: string;
  via: string; cap: string; citta: string; indirizzo: string;
  tel: string; email: string; sito: string;
  orari: string[];
}

export interface ColoriBon { fondo: string; pannello: string; accento: string; testo: string; muto: string }

export interface OpzioniPdf {
  buono: BuonoPdf;
  lang: LinguaBon;        // fronte
  langAdmin: LinguaBon;   // retro (condizioni)
  condizioni: string;     // quelle del ristoratore, una per riga ("" = base)
  risto: RistorantePdf;
  colori: ColoriBon;
  logoFronte: string;     // URL o percorso del sito ("/SVG/x.svg"), "" = nessuno
  logoRetro: string;
  font: Partial<Record<"titoli" | "testo" | "testoBold" | "corsivo", string>>;
  qr: string;             // l'indirizzo dentro il QR
}

/* ------------------------------------------------------------------ */
/* I FILE DEL SITO: `public/` in sviluppo, `build/client` (o `dist/`)  */
/* in produzione. Letti una volta, poi in memoria.                     */
/* ------------------------------------------------------------------ */
const CARTELLE = ["public", "build/client", "dist/client"];
const cache = new Map<string, Uint8Array | null>();
export async function fileDelSito(percorso: string): Promise<Uint8Array | null> {
  const p = percorso.replace(/^\/+/, "");
  if (!p || p.includes("..")) return null;
  if (cache.has(p)) return cache.get(p) ?? null;
  for (const c of CARTELLE) {
    try {
      const b = new Uint8Array(await readFile(join(process.cwd(), c, p)));
      cache.set(p, b);
      return b;
    } catch { /* la prossima */ }
  }
  cache.set(p, null);
  return null;
}

/** Il vestito del sito (`public/bon/bon.json`), o niente. */
export async function vestitoDelSito(): Promise<{ colori?: Partial<ColoriBon>; logo?: string; logoRetro?: string; font?: OpzioniPdf["font"] }> {
  const b = await fileDelSito("bon/bon.json");
  if (!b) return {};
  try { return JSON.parse(new TextDecoder().decode(b)); } catch { return {}; }
}

async function bytesDi(src: string): Promise<Uint8Array | null> {
  if (!src) return null;
  if (/^https?:\/\//i.test(src)) {
    try {
      const r = await fetch(src, { signal: AbortSignal.timeout(5000) });
      return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
    } catch { return null; }
  }
  return fileDelSito(src);
}

/* ------------------------------------------------------------------ */
/* IL LOGO                                                              */
/* ------------------------------------------------------------------ */
type Logo =
  | { tipo: "img"; img: PDFImage; w: number; h: number }
  | { tipo: "svg"; forme: { d: string; colore: RGB | null; opacita: number }[]; vbX: number; vbY: number; w: number; h: number };

function coloreSvg(v: string | null | undefined): RGB | null {
  const s = String(v ?? "").trim().toLowerCase();
  if (!s || s === "none") return null;
  if (/^#[0-9a-f]{3}$/.test(s)) return coloreSvg("#" + [...s.slice(1)].map((c) => c + c).join(""));
  if (/^#[0-9a-f]{6}$/.test(s)) { const c = hexPdf(s); return rgb(c.r, c.g, c.b); }
  if (s === "white" || s === "#fff") return rgb(1, 1, 1);
  if (s === "black") return rgb(0, 0, 0);
  return null;
}
const attr = (tag: string, nome: string) => tag.match(new RegExp(`\\s${nome}\\s*=\\s*"([^"]*)"`, "i"))?.[1] ?? null;
const stileFill = (tag: string) => attr(tag, "style")?.match(/fill\s*:\s*([^;]+)/i)?.[1] ?? null;

/** Le forme di un SVG semplice, come tracciati. Vuoto = non si sa disegnare. */
export function formeSvg(svg: string): { forme: { d: string; fill: string | null; opacita: number }[]; vb: number[] } {
  const vb = (attr(svg.match(/<svg[^>]*>/i)?.[0] ?? "", "viewBox") ?? "").split(/[\s,]+/).map(Number);
  // Le regole <style> delle classi (es. Illustrator: .cls-1{fill:#cda157}).
  const classi = new Map<string, string>();
  for (const m of svg.matchAll(/\.([\w-]+)\s*\{[^}]*fill\s*:\s*([^;}]+)/g)) classi.set(m[1], m[2].trim());
  const forme: { d: string; fill: string | null; opacita: number }[] = [];
  for (const m of svg.matchAll(/<(path|polygon|polyline|rect|circle|ellipse)\b[^>]*>/gi)) {
    const tag = m[0];
    const tipo = m[1].toLowerCase();
    let d = "";
    if (tipo === "path") d = attr(tag, "d") ?? "";
    else if (tipo === "polygon" || tipo === "polyline") {
      const p = (attr(tag, "points") ?? "").trim().split(/[\s,]+/).map(Number);
      for (let i = 0; i + 1 < p.length; i += 2) d += `${i ? "L" : "M"}${p[i]},${p[i + 1]}`;
      if (tipo === "polygon") d += "Z";
    } else if (tipo === "rect") {
      const [x, y, w, h] = ["x", "y", "width", "height"].map((k) => Number(attr(tag, k) ?? 0));
      if (w && h) d = `M${x},${y}h${w}v${h}h${-w}Z`;
    } else {
      const cx = Number(attr(tag, "cx") ?? 0), cy = Number(attr(tag, "cy") ?? 0);
      const rx = Number(attr(tag, tipo === "circle" ? "r" : "rx") ?? 0), ry = Number(attr(tag, tipo === "circle" ? "r" : "ry") ?? 0);
      if (rx && ry) d = `M${cx - rx},${cy}a${rx},${ry} 0 1,0 ${rx * 2},0a${rx},${ry} 0 1,0 ${-rx * 2},0Z`;
    }
    if (!d) continue;
    const cls = attr(tag, "class")?.split(/\s+/).map((c) => classi.get(c)).find(Boolean) ?? null;
    const fill = attr(tag, "fill") ?? stileFill(tag) ?? cls;
    forme.push({ d, fill, opacita: Number(attr(tag, "opacity") ?? 1) || 1 });
  }
  return { forme, vb };
}

async function caricaLogo(doc: PDFDocument, src: string, ripiego: RGB): Promise<Logo | null> {
  const b = await bytesDi(src);
  if (!b) return null;
  const testa = new TextDecoder().decode(b.slice(0, 400)).trim();
  if (/^(<\?xml|<svg|<!--)/i.test(testa) || /\.svg(\?|$)/i.test(src)) {
    const { forme, vb } = formeSvg(new TextDecoder().decode(b));
    if (!forme.length || vb.length !== 4 || !(vb[2] > 0 && vb[3] > 0)) return null;
    return {
      tipo: "svg",
      forme: forme.map((f) => ({ d: f.d, colore: f.fill === null ? ripiego : coloreSvg(f.fill), opacita: f.opacita })),
      vbX: vb[0], vbY: vb[1], w: vb[2], h: vb[3],
    };
  }
  try {
    const png = b[0] === 0x89 && b[1] === 0x50;
    const img = png ? await doc.embedPng(b) : await doc.embedJpg(b);
    return { tipo: "img", img, w: img.width, h: img.height };
  } catch { return null; }
}

/** Disegna il logo dentro una scatola (larghezza max, altezza max), in alto a sinistra in (x, yAlto). Rende l'altezza usata. */
function disegnaLogo(page: PDFPage, logo: Logo, x: number, yAlto: number, maxW: number, maxH: number): number {
  const s = Math.min(maxW / logo.w, maxH / logo.h);
  const w = logo.w * s, h = logo.h * s;
  if (logo.tipo === "img") {
    page.drawImage(logo.img, { x, y: yAlto - h, width: w, height: h });
    return h;
  }
  for (const f of logo.forme) {
    if (!f.colore) continue;
    // drawSvgPath mette l'origine dell'SVG in (x, y) e scende verso il basso.
    page.drawSvgPath(f.d, { x: x - logo.vbX * s, y: yAlto + logo.vbY * s, scale: s, color: f.colore, opacity: f.opacita, borderWidth: 0 });
  }
  return h;
}

/* ------------------------------------------------------------------ */
/* IL DISEGNO                                                           */
/* ------------------------------------------------------------------ */
const MM = 2.8346;
const W = 210 * MM; // 21 x 10 cm, come prima (16/09/2026): una busta, una stampante di casa
const H = 100 * MM;

const col = (hex: string) => { const c = hexPdf(hex); return rgb(c.r, c.g, c.b); };
const lum = (hex: string) => { const c = hexPdf(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };

export async function disegnaBuono(o: OpzioniPdf): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${TESTI_FRONTE[o.lang].bonCadeau} ${o.risto.nome} — ${o.buono.code}`);

  // I caratteri: quelli del sito se ci sono, se no i quattro del PDF.
  const fonte = async (nome: string | undefined, std: StandardFonts): Promise<{ f: PDFFont; std: boolean }> => {
    const b = nome ? await fileDelSito(`bon/${nome}`) : null;
    if (b) { try { return { f: await doc.embedFont(b, { subset: true }), std: false }; } catch { /* file storto */ } }
    return { f: await doc.embedFont(std), std: true };
  };
  const F = {
    titoli: await fonte(o.font.titoli, StandardFonts.TimesRoman),
    testo: await fonte(o.font.testo, StandardFonts.Helvetica),
    bold: await fonte(o.font.testoBold, StandardFonts.HelveticaBold),
    corsivo: await fonte(o.font.corsivo, StandardFonts.TimesRomanItalic),
  };
  type Fnt = typeof F.testo;
  // Le quattro di base non conoscono tutto (WinAnsi): il testo si ripulisce solo per loro.
  // (€, … e • ci sono in WinAnsi: pulisciPdf li toglierebbe, si tengono da parte.)
  const T = (s: string, f: Fnt) => (f.std
    ? s.split(/([€…•])/).map((p) => (/^[€…•]$/.test(p) ? p : pulisciPdf(p))).join("")
    : s.replace(/[\u202F\u00A0]/g, " "));
  const larg = (s: string, size: number, f: Fnt, sp = 0) => f.f.widthOfTextAtSize(T(s, f), size) + Math.max(0, [...s].length - 1) * sp;
  const scrivi = (page: PDFPage, s: string, x: number, y: number, size: number, f: Fnt, c: RGB, sp = 0, opacity = 1) => {
    if (!sp) { page.drawText(T(s, f), { x, y, size, font: f.f, color: c, opacity }); return; }
    let cx = x;
    for (const ch of T(s, f)) { page.drawText(ch, { x: cx, y, size, font: f.f, color: c, opacity }); cx += f.f.widthOfTextAtSize(ch, size) + sp; }
  };
  const righe = (s: string, size: number, f: Fnt, max: number): string[] => {
    const out: string[] = []; let r = "";
    for (const p of String(s).split(/\s+/).filter(Boolean)) {
      const prova = r ? `${r} ${p}` : p;
      if (r && larg(prova, size, f) > max) { out.push(r); r = p; } else r = prova;
    }
    if (r) out.push(r);
    return out;
  };
  const cheCiSta = (s: string, ideale: number, min: number, f: Fnt, max: number, sp = 0) => {
    let z = ideale;
    while (z > min && larg(s, z, f, sp * (z / ideale)) > max) z -= 0.25;
    return z;
  };
  const cornici = (page: PDFPage, c: RGB) => {
    for (const [inset, spess, op] of [[4, 0.85, 0.55], [5.2, 0.42, 0.25]] as const) {
      page.drawRectangle({ x: inset * MM, y: inset * MM, width: W - 2 * inset * MM, height: H - 2 * inset * MM, borderColor: c, borderWidth: spess, borderOpacity: op, opacity: 0 });
    }
  };
  const rhNeg = await fileDelSito("restohub/wordmark-negative.png");
  const rhPos = await fileDelSito("restohub/wordmark.png");
  const timbro = async (page: PDFPage, png: Uint8Array | null, x: number, y: number, w: number, op: number) => {
    if (!png) return;
    try { const i = await doc.embedPng(png); page.drawImage(i, { x, y, width: w, height: (i.height / i.width) * w, opacity: op }); } catch { /* niente timbro */ }
  };

  const C = o.colori;
  const accento = col(C.accento);
  const testo = col(C.testo);
  const muto = col(C.muto);
  const B = o.buono;
  const TF = TESTI_FRONTE[o.lang];
  const euro = (c: number) => euroPdf(c).replace(/\s*EUR$/, " €").replace(",00 €", " €");
  const scadenza = B.expires_at ? String(B.expires_at).split("-").reverse().join("/") : "";

  /* ============================== FRONTE ============================== */
  {
    const page = doc.addPage([W, H]);
    const STUB = 62 * MM;
    page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: col(C.fondo) });
    // Una luce morbida in alto a sinistra: pdf-lib non sfuma, si sovrappongono cerchi trasparenti.
    for (let i = 0; i < 6; i++) page.drawCircle({ x: 0, y: H, size: 260 - i * 36, color: rgb(1, 1, 1), opacity: 0.012 });
    page.drawRectangle({ x: W - STUB, y: 0, width: STUB, height: H, color: col(C.pannello) });
    page.drawLine({ start: { x: W - STUB, y: 0 }, end: { x: W - STUB, y: H }, thickness: 1, color: accento, opacity: 0.6, dashArray: [3, 3] });
    cornici(page, accento);

    const X = 13 * MM;
    const DESTRA = W - STUB - 8 * MM;
    // Logo (o il nome) in alto a sinistra; «BON CADEAU» in alto a destra.
    const logo = await caricaLogo(doc, o.logoFronte, accento);
    let y = H - 11 * MM;
    const hLogo = logo ? disegnaLogo(page, logo, X, y, 34 * MM, 17 * MM) : 0;
    if (!logo) { const n = o.risto.nome; scrivi(page, n, X, y - 16, cheCiSta(n, 20, 11, F.titoli, 90 * MM), F.titoli, testo); }
    const eb = TF.bonCadeau.toUpperCase();
    scrivi(page, eb, DESTRA - larg(eb, 6.4, F.bold, 2.1), H - 11 * MM - 9, 6.4, F.bold, accento, 2.1);

    // L'IMPORTO: il SALDO, cioe' quello che si puo' ancora spendere.
    const cifra = euro(Number(B.balance_cents));
    const zCifra = cheCiSta(cifra, 54, 30, F.titoli, DESTRA - X);
    y = H - 11 * MM - Math.max(hLogo, 15 * MM) - 7 * MM - zCifra * 0.72;
    scrivi(page, cifra, X, y, zCifra, F.titoli, testo);
    y -= 7 * MM;

    // Per chi, da chi: i nomi in grassetto.
    const per = String(B.recipient_name ?? "").trim();
    const da = String(B.sender_name ?? "").trim();
    let x = X;
    const pezzi: [string, Fnt][] = [];
    if (per) pezzi.push([`${TF.per} `, F.testo], [per, F.bold]);
    if (per && da) pezzi.push(["  ·  ", F.testo]);
    if (da) pezzi.push([`${per ? TF.daParteDi : TF.daParteDi.charAt(0).toUpperCase() + TF.daParteDi.slice(1)} `, F.testo], [da, F.bold]);
    for (const [s, f] of pezzi) { scrivi(page, s, x, y, 8.6, f, f === F.bold ? testo : muto); x += larg(s, 8.6, f); }
    if (pezzi.length) y -= 5 * MM;
    if (Number(B.balance_cents) !== Number(B.initial_cents)) {
      scrivi(page, TF.restano(euro(Number(B.balance_cents)), euro(Number(B.initial_cents))), X, y, 7, F.testo, muto);
      y -= 4.5 * MM;
    }
    // Il messaggio di chi regala: al massimo tre righe.
    const msg = String(B.message ?? "").trim();
    if (msg) {
      const r = righe(`« ${msg} »`, 9.6, F.corsivo, 98 * MM);
      const tre = r.slice(0, 3);
      if (r.length > 3) tre[2] = tre[2].replace(/\s*\S*$/, "") + " … »";
      for (const riga of tre) { scrivi(page, riga, X, y, 9.6, F.corsivo, testo, 0, 0.92); y -= 13; }
    }
    // Piede: indirizzo · telefono · sito, e il timbro RestoHub.
    const piede = [o.risto.indirizzo, o.risto.tel, sitoLeggibile(o.risto.sito)].filter(Boolean).join("  ·  ");
    const yPiede = 10.5 * MM;
    if (piede) scrivi(page, piede, X, yPiede, cheCiSta(piede, 6.6, 5, F.testo, DESTRA - X - 22 * MM, 0), F.testo, muto);
    await timbro(page, rhNeg, DESTRA - 15 * MM, yPiede - 1.2, 15 * MM, 0.5);

    // IL TAGLIANDO: codice, QR, scadenza, come si usa.
    const cx = W - STUB / 2;
    let ys = H - 10 * MM - 6;
    const etich = TF.votreCode.toUpperCase();
    scrivi(page, etich, cx - larg(etich, 5.8, F.bold, 2) / 2, ys, 5.8, F.bold, accento, 2);
    ys -= 6 * MM;
    const zCod = cheCiSta(B.code, 9.2, 6, F.bold, STUB - 12 * MM, 1.3);
    scrivi(page, B.code, cx - larg(B.code, zCod, F.bold, 1.3 * zCod / 9.2) / 2, ys, zCod, F.bold, testo, 1.3 * zCod / 9.2);
    ys -= 4 * MM;
    // Il QR: moduli scuri su una piastrella chiara, qualunque sia il fondo.
    const qr = qrcode(0, "M");
    qr.addData(o.qr);
    qr.make();
    const n = qr.getModuleCount();
    const lato = 27 * MM;
    const chiaro = lum(C.testo) > 0.6 ? C.testo : "#ffffff";
    const scuro = lum(C.pannello) < 0.25 ? C.pannello : "#111111";
    const m = lato / (n + 4);
    const qx = cx - lato / 2, qy = ys - lato;
    page.drawRectangle({ x: qx, y: qy, width: lato, height: lato, color: col(chiaro) });
    for (let r = 0; r < n; r++) for (let c2 = 0; c2 < n; c2++) {
      if (qr.isDark(r, c2)) page.drawRectangle({ x: qx + (c2 + 2) * m, y: qy + lato - (r + 3) * m, width: m * 1.02, height: m * 1.02, color: col(scuro) });
    }
    ys = qy - 5 * MM;
    const val = scadenza ? TF.valable(scadenza) : TF.senzaScadenza;
    scrivi(page, val, cx - larg(val, 6.8, F.testo) / 2, ys, 6.8, F.testo, testo);
    const uso = righe(TF.uso, 6, F.testo, STUB - 14 * MM).slice(0, 5);
    let yu = 10 * MM + (uso.length - 1) * 8.4;
    for (const r of uso) { scrivi(page, r, cx - larg(r, 6, F.testo) / 2, yu, 6, F.testo, muto); yu -= 8.4; }
  }

  /* =============================== RETRO =============================== */
  {
    const page = doc.addPage([W, H]);
    const TR = TESTI_RETRO[o.langAdmin];
    // Sul bianco l'accento puo' non leggersi (oro chiaro): si scurisce.
    const acc = (() => { const c = inchiostroPdf(C.accento, 0.3); return rgb(c.r * 0.82, c.g * 0.82, c.b * 0.82); })();
    const scuro = lum(C.fondo) < 0.3 ? col(C.fondo) : rgb(0.1, 0.12, 0.1);
    const grigio = rgb(0.42, 0.42, 0.38);
    page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(1, 1, 1) });
    cornici(page, col(C.accento));
    const COL = 62 * MM;
    page.drawLine({ start: { x: COL, y: 5.2 * MM }, end: { x: COL, y: H - 5.2 * MM }, thickness: 0.55, color: col(C.accento), opacity: 0.45 });

    // Sinistra: logo, indirizzo, contatti, orari, sito, timbro.
    const X = 11 * MM;
    let y = H - 12 * MM;
    const logo = await caricaLogo(doc, o.logoRetro, acc);
    if (logo) y -= disegnaLogo(page, logo, X, y, 32 * MM, 16 * MM) + 7 * MM;
    else { scrivi(page, o.risto.nome, X, y - 14, cheCiSta(o.risto.nome, 16, 9, F.titoli, COL - X - 5 * MM), F.titoli, scuro); y -= 14 + 7 * MM; }
    const MAXL = COL - X - 5 * MM;
    const blocco = (etichetta: string, valori: string[]) => {
      const v = valori.filter(Boolean);
      if (!v.length || y < 24 * MM) return;
      scrivi(page, etichetta.toUpperCase(), X, y, 5.6, F.bold, acc, 1.6);
      y -= 10;
      for (const riga of v) {
        for (const r of righe(riga, 7, F.testo, MAXL)) { scrivi(page, r, X, y, 7, F.testo, scuro); y -= 9.6; }
      }
      y -= 6;
    };
    const indirizzo = o.risto.via && o.risto.citta ? [o.risto.via, `${o.risto.cap} ${o.risto.citta}`.trim()] : [o.risto.indirizzo];
    blocco(TR.indirizzo, indirizzo);
    blocco(TR.prenota, [o.risto.tel, o.risto.email]);
    blocco(TR.orari, o.risto.orari.slice(0, 4));
    blocco(TR.online, [sitoLeggibile(o.risto.sito)]);
    await timbro(page, rhPos, X, 10 * MM, 14 * MM, 0.6);

    // Destra: le condizioni del ristoratore, nella lingua del suo admin.
    const XD = COL + 9 * MM;
    const MAXD = W - XD - 13 * MM;
    let yd = H - 12 * MM - 15;
    scrivi(page, TR.titolo, XD, yd, cheCiSta(TR.titolo, 15, 10, F.titoli, MAXD), F.titoli, scuro);
    yd -= 5 * MM;
    const sotto = `${TESTI_FRONTE[o.langAdmin].bonCadeau.toUpperCase()}  ·  ${B.code}`;
    scrivi(page, sotto, XD, yd, 5.8, F.bold, acc, 1.8);
    yd -= 7 * MM;
    const cond = condizioniDa(o.condizioni, o.langAdmin);
    // Il corpo piu' grande con cui tutte ci stanno sopra il piede.
    let z = 7.1;
    const spazio = yd - 15 * MM;
    const altezza = (s: number) => cond.reduce((t, c) => t + righe(c, s, F.testo, MAXD - 5 * MM).length * s * 1.42 + s * 0.75, 0);
    while (z > 5.4 && altezza(z) > spazio) z -= 0.2;
    cond.forEach((c, i) => {
      scrivi(page, String(i + 1), XD, yd, z * 0.85, F.bold, acc);
      for (const r of righe(c, z, F.testo, MAXD - 5 * MM)) { scrivi(page, r, XD + 5 * MM, yd, z, F.testo, scuro); yd -= z * 1.42; }
      yd -= z * 0.75;
    });
    const firma = [o.risto.nome, sitoLeggibile(o.risto.sito)].filter(Boolean).join("  ·  ");
    scrivi(page, firma, XD, 10.5 * MM, 6, F.testo, grigio);
  }

  return doc.save();
}
