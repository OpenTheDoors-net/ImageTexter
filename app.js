'use strict';
/* Remplacer un texte dans un lot d'images — 100 % côté client.
 * OCR : Tesseract.js (WASM, auto-hébergé dans ./vendor)  ·  ZIP : JSZip  ·  Rendu : Canvas 2D */

const $ = (s, r = document) => r.querySelector(s);
const IMG_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp', gif: 'image/gif', avif: 'image/avif' };
const OUT_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

const state = { items: [], nextId: 1, view: -1, mode: 'after', zoomActual: false, draw: false };
let pool = null;            // { lang, workers: [] }
let scanning = false, rescanRequested = false;

/* ------------------------------------------------------------------ utilitaires */
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const extOf = n => (n.match(/\.([A-Za-z0-9]+)$/) || [, ''])[1].toLowerCase();
function toast(msg, ms = 3500) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name.split('/').pop();
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const canvasToBlob = (c, type, q) => new Promise(res => c.toBlob(res, type, q));

/* ------------------------------------------------------------------ options */
function readOpts() {
  return {
    find: $('#find').value, replace: $('#replace').value.replace(/[\r\n]+/g, ' '),
    cs: $('#cs').checked, whole: $('#whole').checked, fuzzy: $('#fuzzy').checked,
    family: $('#font').value, weight: $('#weight').value, italic: $('#italic').checked,
    sizePct: +$('#size').value, fit: $('#fit').value, align: $('#align').value,
    autoColor: $('#autocolor').checked, color: $('#color').value, padPct: +$('#pad').value,
    outfmt: $('#outfmt').value, quality: +$('#quality').value / 100, suffix: $('#suffix').value,
    keepAll: $('#keepall').checked,
  };
}
function ocrCfg() {
  const lang = $('#lang').value, psm = $('#psm').value, scale = $('#scale').value;
  return { lang, langs: lang.split('+'), psm, scale, key: `${lang}|${psm}|${scale}` };
}

/* ------------------------------------------------------------------ ajout de fichiers */
async function addFiles(list) {
  const files = [...list];
  let added = 0, skipped = 0;
  for (const f of files) {
    const ext = extOf(f.name);
    if (ext === 'zip' || f.type === 'application/zip' || f.type === 'application/x-zip-compressed') {
      try {
        const zip = await JSZip.loadAsync(f);
        const entries = Object.values(zip.files).filter(e => !e.dir && IMG_EXT[extOf(e.name)] &&
          !/(^|\/)(__MACOSX|\.)/.test(e.name) && !/(^|\/)\._/.test(e.name));
        entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        for (const e of entries) {
          const buf = await e.async('arraybuffer');
          (await addImage(e.name, new Blob([buf], { type: IMG_EXT[extOf(e.name)] }))) ? added++ : skipped++;
        }
        if (!entries.length) toast(t('noImagesInZip', { name: f.name }));
      } catch (err) { console.error(err); toast(t('zipBad', { name: f.name })); }
    } else if (f.type.startsWith('image/') || IMG_EXT[ext]) {
      const blob = f.type ? f : new Blob([f], { type: IMG_EXT[ext] });
      (await addImage(f.webkitRelativePath || f.name || `image-${state.nextId}.png`, blob)) ? added++ : skipped++;
    } else skipped++;
  }
  if (skipped) toast(t('skipped', { n: skipped }));
  if (added) { renderGrid(); refresh(); scanAll(); }
}

async function addImage(name, blob) {
  try {
    const bitmap = await createImageBitmap(blob);
    let nm = name, k = 2;
    const taken = new Set(state.items.map(i => i.name));
    while (taken.has(nm)) nm = name.replace(/(\.[^./]+)?$/, ` (${k++})$1`);
    state.items.push({
      id: state.nextId++, name: nm, blob, type: blob.type || IMG_EXT[extOf(nm)] || 'image/png',
      url: URL.createObjectURL(blob), bitmap, w: bitmap.width, h: bitmap.height,
      status: 'queued', scanKey: null, lines: [], off: new Set(), matches: [], manual: [], el: null,
    });
    return true;
  } catch (e) { console.warn('Image illisible', name, e); return false; }
}

/* ------------------------------------------------------------------ OCR */
function ocrScaleFor(item, cfg) {
  let s = cfg.scale === 'auto' ? (Math.max(item.w, item.h) < 1000 ? 3 : Math.max(item.w, item.h) < 2000 ? 2 : 1) : +cfg.scale;
  return Math.max(0.5, Math.min(s, 6000 / Math.max(item.w, item.h)));
}

async function ensureWorkers(cfg, want) {
  if (pool && pool.lang !== cfg.lang) { await Promise.all(pool.workers.map(w => w.terminate())); pool = null; }
  if (!pool) pool = { lang: cfg.lang, workers: [] };
  const base = new URL('./vendor/', location.href);
  const max = clamp((navigator.hardwareConcurrency || 2) - 1, 1, 4);
  const n = clamp(want, 1, max);
  while (pool.workers.length < n) {
    const p = Tesseract.createWorker(cfg.langs, 1, {
      workerPath: new URL('worker.min.js', base).href,
      corePath: new URL('core', base).href,
      langPath: new URL('lang', base).href,
      gzip: true, cacheMethod: 'none',
    });
    pool.workers.push(await p);
  }
  return pool.workers.slice(0, n);
}

async function scanAll() {
  if (scanning) { rescanRequested = true; return; }
  scanning = true;
  try {
    do {
      rescanRequested = false;
      const cfg = ocrCfg();
      const needs = i => i.scanKey !== cfg.key && i.status !== 'scanning';
      state.items.forEach(i => { if (needs(i)) { i.status = 'queued'; i.lines = []; i.matches = []; } });
      const todo = state.items.filter(needs);
      if (!todo.length) break;
      updateAll();
      let done = 0;
      setProgress(0, todo.length);
      let workers;
      try { workers = await ensureWorkers(cfg, todo.length); }
      catch (e) { console.error(e); toast(t('ocrStartFail') + (e.message || e), 8000); todo.forEach(i => (i.status = 'error')); updateAll(); break; }
      await Promise.all(workers.map(async worker => {
        await worker.setParameters({ tessedit_pageseg_mode: cfg.psm });
        for (;;) {
          if (rescanRequested) return;
          const item = state.items.find(i => i.scanKey !== cfg.key && i.status === 'queued');
          if (!item) return;
          item.status = 'scanning'; updateCard(item);
          try {
            const s = ocrScaleFor(item, cfg);
            const c = document.createElement('canvas');
            c.width = Math.round(item.w * s); c.height = Math.round(item.h * s);
            const x = c.getContext('2d');
            x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
            x.imageSmoothingQuality = 'high'; x.drawImage(item.bitmap, 0, 0, c.width, c.height);
            const { data } = await worker.recognize(c, {}, { blocks: true });
            item.lines = parseOcr(data, c.width / item.w, c.height / item.h);
            snapWords(item);
            item.status = 'ready';
          } catch (e) { console.error(e); item.status = 'error'; }
          item.scanKey = cfg.key;
          done++; setProgress(done, todo.length);
          recompute(item, readOpts());
          updateAll(item);
        }
      }));
    } while (rescanRequested || state.items.some(i => i.status === 'queued'));
  } finally {
    scanning = false; setProgress(0, 0); updateAll();
  }
}

function parseOcr(data, sx, sy) {
  const lines = [];
  const box = b => ({ x0: b.x0 / sx, y0: b.y0 / sy, x1: b.x1 / sx, y1: b.y1 / sy });
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    const words = [];
    for (const w of l.words || []) {
      const text = (w.text || '').trim();
      if (!text) continue;
      const wb = box(w.bbox);
      const syms = (w.symbols || []).filter(s => s.text && s.bbox);
      let chars = [];
      if (syms.length && syms.map(s => s.text).join('') === text) {
        for (const s of syms) {
          const sb = box(s.bbox), cs = Array.from(s.text);
          cs.forEach((ch, k) => chars.push({ ch, box: { x0: sb.x0 + (sb.x1 - sb.x0) * k / cs.length, x1: sb.x0 + (sb.x1 - sb.x0) * (k + 1) / cs.length, y0: sb.y0, y1: sb.y1 } }));
        }
      } else {
        const cs = Array.from(text);
        cs.forEach((ch, k) => chars.push({ ch, box: { x0: wb.x0 + (wb.x1 - wb.x0) * k / cs.length, x1: wb.x0 + (wb.x1 - wb.x0) * (k + 1) / cs.length, y0: wb.y0, y1: wb.y1 } }));
      }
      chars.forEach(c => (c.wi = words.length));
      words.push({ text, box: wb, chars, conf: w.confidence });
    }
    if (words.length) lines.push({ words });
  }
  return lines;
}

/* Recale les boîtes de caractères sur l'encre réelle : Tesseract répartit les caractères d'un mot
 * de façon approximative. Si le nombre de « plages de colonnes d'encre » égale le nombre de
 * caractères, on les associe un à un ; sinon on garde les boîtes OCR. */
function snapWords(item) {
  const c = document.createElement('canvas'); c.width = item.w; c.height = item.h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(item.bitmap, 0, 0);
  for (const l of item.lines) for (const w of l.words) { try { snapWord(ctx, item.w, item.h, w); } catch (e) { /* on garde l'OCR */ } }
  c.width = c.height = 0;
}
function snapWord(ctx, W, H, w) {
  const n = w.chars.length; if (n < 2) return;
  const b = w.box;
  const x = clamp(Math.floor(b.x0) - 1, 0, W - 1), cw = clamp(Math.ceil(b.x1) + 1, x + 1, W) - x;
  const y = clamp(Math.floor(b.y0), 0, H - 1), ch = clamp(Math.ceil(b.y1), y + 1, H) - y;
  const ya = Math.max(0, y - 2), yb = Math.min(H, y + ch + 2), top = y - ya;
  const d = ctx.getImageData(x, ya, cw, yb - ya).data;
  const strip = rows => [0, 1, 2].map(k => { const v = []; for (const r of rows) for (let i = 0; i < cw; i++) v.push(d[(r * cw + i) * 4 + k]); return median(v); });
  const above = [...Array(top).keys()], below = [...Array(yb - ya - top - ch).keys()].map(k => top + ch + k);
  const bgT = strip(above.length ? above : below), bgB = strip(below.length ? below : above);
  const col = new Float32Array(cw); let mx = 0;
  for (let j = 0; j < ch; j++) {
    const t = (j + 0.5) / ch, bg = [0, 1, 2].map(k => bgT[k] * (1 - t) + bgB[k] * t);
    for (let i = 0; i < cw; i++) {
      const k = ((top + j) * cw + i) * 4, v = Math.hypot(d[k] - bg[0], d[k + 1] - bg[1], d[k + 2] - bg[2]);
      if (v > col[i]) col[i] = v;
    }
  }
  for (const v of col) if (v > mx) mx = v;
  if (mx < 60) return;
  const thr = Math.max(28, 0.15 * mx), runs = [];
  for (let i = 0; i < cw; i++) if (col[i] > thr) { if (runs.length && runs[runs.length - 1][1] === i) runs[runs.length - 1][1] = i + 1; else runs.push([i, i + 1]); }
  if (runs.length !== n) return;
  w.chars.forEach((c, k) => { c.box.x0 = x + runs[k][0]; c.box.x1 = x + runs[k][1]; });
}

/* ------------------------------------------------------------------ recherche */
function lineIndex(line) {
  if (line._idx) return line._idx;
  let s = ''; const map = [], wstart = [];
  line.words.forEach((w, wi) => {
    if (wi) { s += ' '; map.push(null); }
    wstart.push(s.length);
    for (const c of w.chars) for (let k = 0; k < c.ch.length; k++) { s += c.ch[k]; map.push(c); }
  });
  return (line._idx = { s, map, wstart });
}
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function buildRegex(q, o) {
  let src = q.trim().split(/\s+/).map(escapeRe).join('\\s+');
  if (o.whole) src = `(?<![\\p{L}\\p{N}_])${src}(?![\\p{L}\\p{N}_])`;
  return new RegExp(src, 'gu' + (o.cs ? '' : 'i'));
}
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
function fuzzyRanges(line, idx, q, o, taken) {
  const toks = q.trim().split(/\s+/), n = toks.length;
  const norm = t => (o.cs ? t : t.toLowerCase());
  const target = norm(toks.join(' '));
  if (target.length < 4) return [];
  const thr = Math.floor(target.length * 0.25);
  const cores = line.words.map(w => {
    const m = /[\p{L}\p{N}]/u.exec(w.text);
    if (!m) return null;
    let hi = w.text.length; while (hi > m.index && !/[\p{L}\p{N}]/u.test(w.text[hi - 1])) hi--;
    return { lo: m.index, hi, t: w.text.slice(m.index, hi) };
  });
  const out = [];
  for (let i = 0; i + n <= line.words.length; i++) {
    const win = cores.slice(i, i + n);
    if (win.some(c => !c)) continue;
    const str = norm(win.map(c => c.t).join(' '));
    if (lev(str, target, thr) > thr) continue;
    const a = idx.wstart[i] + win[0].lo, b = idx.wstart[i + n - 1] + win[n - 1].hi;
    if (taken.some(([x, y]) => a < y && b > x)) continue;
    out.push([a, b]); i += n - 1;
  }
  return out;
}
function union(boxes) {
  return boxes.reduce((u, b) => ({ x0: Math.min(u.x0, b.x0), y0: Math.min(u.y0, b.y0), x1: Math.max(u.x1, b.x1), y1: Math.max(u.y1, b.y1) }),
    { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
}
/* Partie de la ligne située après la correspondance (mots contigus), pour pouvoir la décaler. */
function restOfLine(line, cs, box, idx, end) {
  const ws = line.words, bh = box.y1 - box.y0;
  const last = Math.max(...cs.map(c => c.wi));
  let nx = end; while (nx < idx.map.length && !idx.map[nx]) nx++;
  const seg = { start: Math.max(box.x1, nx < idx.map.length ? idx.map[nx].box.x0 : box.x1), x1: Math.max(box.x1, ws[last].box.x1), y0: Math.min(box.y0, ws[last].box.y0), y1: Math.max(box.y1, ws[last].box.y1), next: Infinity };
  for (let k = last; k + 1 < ws.length; k++) {
    if (ws[k + 1].box.x0 - ws[k].box.x1 > bh * 1.6) { seg.next = ws[k + 1].box.x0; break; }
    seg.x1 = Math.max(seg.x1, ws[k + 1].box.x1); seg.y0 = Math.min(seg.y0, ws[k + 1].box.y0); seg.y1 = Math.max(seg.y1, ws[k + 1].box.y1);
  }
  return seg;
}
function findInItem(item, o) {
  const out = [], q = o.find.trim();
  if (!q || item.status !== 'ready') return out;
  const re = buildRegex(q, o);
  for (const line of item.lines) {
    const idx = lineIndex(line);
    const ranges = [];
    re.lastIndex = 0;
    for (let m; (m = re.exec(idx.s));) { if (!m[0].length) { re.lastIndex++; continue; } ranges.push([m.index, m.index + m[0].length]); }
    if (o.fuzzy) ranges.push(...fuzzyRanges(line, idx, q, o, ranges));
    for (const [a, b] of ranges) {
      const cs = new Set(); for (let i = a; i < b; i++) if (idx.map[i]) cs.add(idx.map[i]);
      if (!cs.size) continue;
      const box = union([...cs].map(c => c.box));
      out.push({ box, text: idx.s.slice(a, b), ctx: idx.s, key: `${Math.round(box.x0)}_${Math.round(box.y0)}`, lineIdx: item.lines.indexOf(line), seg: restOfLine(line, [...cs], box, idx, b) });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ effacement + rendu du texte */
const cdist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2], (a[3] - b[3]) * 0.6);
const median = arr => { const s = arr.slice().sort((x, y) => x - y); return s[s.length >> 1]; };

/* Médiane glissante : écarte les échantillons de bord « pollués » par un glyphe voisin. */
function cleanSide(arr, TH) {
  return arr.map((p, i) => {
    const w = arr.slice(Math.max(0, i - 8), i + 9);
    const loc = [0, 1, 2, 3].map(c => median(w.map(q => q[c])));
    return cdist(p, loc) > TH ? loc : p;
  });
}
function ringOf(at, r) {
  const ring = [];
  for (let off = 1; off <= 2; off++) {
    for (let i = -off; i <= r.w + off - 1; i++) ring.push(at(r.x + i, r.y - off), at(r.x + i, r.y + r.h - 1 + off));
    for (let j = 0; j < r.h; j++) ring.push(at(r.x - off, r.y + j), at(r.x + r.w - 1 + off, r.y + j));
  }
  return ring;
}
function reader(ctx, r, W, H, M = 3) {
  const rx = Math.max(0, r.x - M), ry = Math.max(0, r.y - M);
  const rw = Math.min(W, r.x + r.w + M) - rx, rh = Math.min(H, r.y + r.h + M) - ry;
  const img = ctx.getImageData(rx, ry, rw, rh), d = img.data;
  const at = (px, py) => {
    px = clamp(px, rx, rx + rw - 1); py = clamp(py, ry, ry + rh - 1);
    const i = ((py - ry) * rw + (px - rx)) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]];
  };
  return { img, d, at, rx, ry, rw, rh };
}

/* Couleur estimée du texte : pixels de la zone les plus éloignés du fond. */
function estimateFg(ctx, r, W, H) {
  const { d, at, rx, ry, rw } = reader(ctx, r, W, H);
  const ring = ringOf(at, r);
  const bg = [0, 1, 2, 3].map(c => median(ring.map(p => p[c])));
  const px = (i, j) => { const k = ((r.y + j - ry) * rw + (r.x + i - rx)) * 4; return [d[k], d[k + 1], d[k + 2], d[k + 3]]; };
  let maxD = 0; const dists = new Float32Array(r.w * r.h);
  for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) { const v = cdist(px(i, j), bg); dists[j * r.w + i] = v; if (v > maxD) maxD = v; }
  let fg;
  if (maxD < 35) { const lum = 0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2]; fg = lum > 140 ? [20, 20, 20] : [245, 245, 245]; }
  else {
    const acc = [0, 0, 0]; let n = 0;
    for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) if (dists[j * r.w + i] >= maxD * 0.75) { const p = px(i, j); for (let c = 0; c < 3; c++) acc[c] += p[c]; n++; }
    fg = acc.map(v => v / n);
  }
  return `rgb(${fg[0] | 0},${fg[1] | 0},${fg[2] | 0})`;
}

/* Efface la zone r en interpolant le fond depuis son pourtour (moyenne des interpolations H et V). */
function inpaint(ctx, r, W, H) {
  const { img, d, at, rx, ry, rw } = reader(ctx, r, W, H);
  const TH = 60;
  const ring = ringOf(at, r);
  const bg = [0, 1, 2, 3].map(c => median(ring.map(p => p[c])));
  const avg2 = (p, q) => [0, 1, 2, 3].map(c => (p[c] + q[c]) / 2);
  const L = [], R = [], T = [], B = [];
  for (let j = 0; j < r.h; j++) {
    L.push(avg2(at(r.x - 1, r.y + j), at(r.x - 2, r.y + j)));
    R.push(avg2(at(r.x + r.w, r.y + j), at(r.x + r.w + 1, r.y + j)));
  }
  for (let i = 0; i < r.w; i++) {
    T.push(avg2(at(r.x + i, r.y - 1), at(r.x + i, r.y - 2)));
    B.push(avg2(at(r.x + i, r.y + r.h), at(r.x + i, r.y + r.h + 1)));
  }
  const [cL, cR, cT, cB] = [L, R, T, B].map(a => cleanSide(a, TH));
  for (let j = 0; j < r.h; j++) {
    const s = (j + 0.5) / r.h;
    for (let i = 0; i < r.w; i++) {
      const t = (i + 0.5) / r.w, k = ((r.y + j - ry) * rw + (r.x + i - rx)) * 4;
      for (let c = 0; c < 4; c++) {
        const hh = cL[j][c] * (1 - t) + cR[j][c] * t, vv = cT[i][c] * (1 - s) + cB[i][c] * s;
        d[k + c] = (hh + vv) / 2;
      }
    }
  }
  ctx.putImageData(img, rx, ry);
}

/* Les boîtes OCR par caractère sont approximatives : on étend les bords gauche/droite
 * tant que la colonne voisine contient de l'encre (écart au fond de la ligne). */
function refineBox(ctx, W, H, box) {
  const bh = box.y1 - box.y0, ext = Math.ceil(bh * 0.35);
  const x = clamp(Math.floor(box.x0 - ext), 0, W - 1);
  const w = clamp(Math.ceil(box.x1 + ext), x + 1, W) - x;
  const y = clamp(Math.floor(box.y0), 0, H - 1), h = clamp(Math.ceil(box.y1), y + 1, H) - y;
  const ya = Math.max(0, y - 2), yb = Math.min(H, y + h + 2);       // lecture avec 2 lignes de contexte
  const d = ctx.getImageData(x, ya, w, yb - ya).data, top = y - ya;
  const strip = rows => [0, 1, 2].map(c => { const v = []; for (const r of rows) for (let i = 0; i < w; i++) v.push(d[(r * w + i) * 4 + c]); return median(v); });
  const above = [...Array(top).keys()], below = [...Array(yb - ya - top - h).keys()].map(k => top + h + k);
  const inside = [...Array(h).keys()].map(k => top + k);
  const bgT = strip(above.length ? above : below.length ? below : inside);
  const bgB = strip(below.length ? below : above.length ? above : inside);
  const col = new Float32Array(w);
  for (let j = 0; j < h; j++) {
    const t = (j + 0.5) / h, bg = [0, 1, 2].map(c => bgT[c] * (1 - t) + bgB[c] * t);
    for (let i = 0; i < w; i++) {
      const k = ((top + j) * w + i) * 4, v = Math.hypot(d[k] - bg[0], d[k + 1] - bg[1], d[k + 2] - bg[2]);
      if (v > col[i]) col[i] = v;
    }
  }
  const inner = col.slice(clamp(Math.floor(box.x0 - x), 0, w - 1), clamp(Math.ceil(box.x1 - x), 1, w));
  const thr = Math.max(28, 0.15 * Math.max(0, ...inner));
  let i1 = clamp(Math.ceil(box.x1 - x), 0, w - 1), i0 = clamp(Math.floor(box.x0 - x), 0, w - 1);
  for (let n = 0; n < ext && i1 + 1 < w && col[i1] > thr; n++) i1++;
  for (let n = 0; n < ext && i0 > 0 && col[i0] > thr; n++) i0--;
  return { x0: Math.min(box.x0, x + i0), x1: Math.max(box.x1, x + i1 + 1), y0: box.y0, y1: box.y1 };
}

function replaceOne(ctx, W, H, m, o, acc) {
  const reflow = o.fit === 'reflow' && m.seg;
  const akey = reflow ? m.lineIdx + '|' + m.seg.next : '';
  const shift = reflow ? (acc[akey] || 0) : 0; // décalage cumulé dû aux remplacements déjà faits plus à gauche
  const seg = reflow ? { ...m.seg, start: m.seg.start + shift, x1: m.seg.x1 + shift } : null;
  const b = refineBox(ctx, W, H, { ...m.box, x0: m.box.x0 + shift, x1: m.box.x1 + shift }), bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  const padv = Math.max(1, Math.round(bh * o.padPct / 100)), padh = Math.ceil(padv * 0.6) + 1;
  const rectOf = (xa, ya, xb, yb) => {
    const x = clamp(Math.floor(xa), 0, W - 1), y = clamp(Math.floor(ya), 0, H - 1);
    return { x, y, w: clamp(Math.ceil(xb), x + 1, W) - x, h: clamp(Math.ceil(yb), y + 1, H) - y };
  };
  const fgAuto = o.autoColor ? estimateFg(ctx, rectOf(b.x0 - padh, b.y0 - padv, b.x1 + padh, b.y1 + padv), W, H) : o.color;

  /* mesures du texte */
  const istyle = o.italic ? 'italic ' : '';
  let style = `${istyle}${o.weight === '700' ? '700' : '400'} `;
  const measure = (t, size, st = style) => {
    ctx.font = `${st}${size}px ${o.family}`;
    const mt = ctx.measureText(t);
    return { w: mt.actualBoundingBoxLeft + mt.actualBoundingBoxRight, abl: mt.actualBoundingBoxLeft, asc: mt.actualBoundingBoxAscent, desc: mt.actualBoundingBoxDescent };
  };
  const reg100 = measure(m.text, 100, `${istyle}400 `);
  const sizeH = bh / Math.max(1, reg100.asc + reg100.desc) * 100;
  if (o.weight === 'auto') { // gras si la largeur d'origine colle mieux à la version grasse
    const wr = measure(m.text, sizeH, `${istyle}400 `).w, wb = measure(m.text, sizeH, `${istyle}700 `).w;
    style = `${istyle}${wb - wr > sizeH * 0.15 && Math.abs(bw - wb) < Math.abs(bw - wr) ? '700' : '400'} `;
  }
  const o100 = measure(m.text, 100);
  let size = sizeH;
  if (m.text.replace(/\s/g, '').length >= 3 && o100.w > 0) size = clamp(bw / o100.w * 100, sizeH * 0.7, sizeH * 1.35);
  size = Math.max(4, size * o.sizePct / 100);
  const rtxt = m.rep ? m.rep : o.replace;
  const mo = measure(m.text, size), mn = measure(rtxt, size);
  const baseline = b.y1 - mo.desc;

  /* largeur finale et éventuel décalage de la suite de la ligne */
  let sx = 1, delta = 0, left;
  if (reflow) {
    const segEnd = seg.x1;
    const limit = (seg.next === Infinity ? W - bh : seg.next - bh * 0.5);
    const allowed = bw + Math.max(0, limit - segEnd);
    if (mn.w > allowed) sx = allowed / mn.w;
    delta = mn.w * sx - bw; left = b.x0;
  } else {
    if (mn.w > 0) {
      if (o.fit === 'shrink' && mn.w > bw) sx = bw / mn.w;
      else if (o.fit === 'always') sx = clamp(bw / mn.w, 0.5, 2);
    }
    const dw = mn.w * sx;
    left = o.align === 'left' || o.fit === 'reflow' ? b.x0 : o.align === 'center' ? b.x0 + (bw - dw) / 2 : b.x1 - dw;
  }
  if (!rtxt) delta = reflow ? -bw : 0;

  /* effacement (et déplacement de la suite si nécessaire) */
  const moveRest = reflow && Math.abs(delta) > 0.5 && seg.x1 > Math.max(seg.start, b.x1);
  if (moveRest) {
    const segEnd = seg.x1;
    const sy0 = Math.min(b.y0, seg.y0) - padv, sy1 = Math.max(b.y1, seg.y1) + padv;
    const start = Math.max(seg.start, b.x1);
    const snap = rectOf(start - 1, sy0, segEnd + 1, sy1);
    const data = ctx.getImageData(snap.x, snap.y, snap.w, snap.h);
    inpaint(ctx, rectOf(b.x0 - padh, sy0, Math.max(segEnd, segEnd + delta) + padh, sy1), W, H);
    ctx.putImageData(data, Math.round(snap.x + delta), snap.y);
  } else {
    inpaint(ctx, rectOf(b.x0 - padh, b.y0 - padv, b.x1 + padh, b.y1 + padv), W, H);
  }
  if (reflow) acc[akey] = shift + delta;
  if (!rtxt) return;

  ctx.save();
  ctx.font = `${style}${size}px ${o.family}`;
  ctx.fillStyle = fgAuto;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.translate(left, baseline); ctx.scale(sx, 1);
  ctx.fillText(rtxt, mn.abl, 0);
  ctx.restore();
}

function renderItem(item, matches, o, canvas) {
  canvas.width = item.w; canvas.height = item.h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(item.bitmap, 0, 0);
  const acc = {};
  // de gauche à droite dans chaque ligne ; les décalages cumulés sont répercutés sur les correspondances suivantes
  const todo = matches.filter(m => !item.off.has(m.key)).sort((a, b) => a.lineIdx - b.lineIdx || a.box.x0 - b.box.x0);
  for (const m of todo) replaceOne(ctx, item.w, item.h, m, o, acc);
  return canvas;
}

/* ------------------------------------------------------------------ grille & état */
function renderGrid() {
  const g = $('#grid'); g.textContent = '';
  state.items.forEach((item, idx) => {
    const card = document.createElement('div'); card.className = 'card'; card.tabIndex = 0;
    card.innerHTML = '<div class="thumb"><img alt="" loading="lazy"></div><div class="meta"><span class="nm"></span><span class="st"></span></div><button class="rm">✕</button>';
    $('.rm', card).title = t('remove');
    $('img', card).src = item.url;
    $('.nm', card).textContent = item.name; $('.nm', card).title = item.name;
    card.addEventListener('click', e => { if (e.target.closest('.rm')) return; openViewer(state.items.indexOf(item)); });
    card.addEventListener('keydown', e => { if (e.key === 'Enter') openViewer(state.items.indexOf(item)); });
    $('.rm', card).addEventListener('click', () => removeItem(item));
    item.el = card; g.appendChild(card); updateCard(item);
  });
  $('#toolbar').hidden = !state.items.length;
  $('#drop').classList.toggle('compact', !!state.items.length);
}
function removeItem(item) {
  state.items.splice(state.items.indexOf(item), 1); URL.revokeObjectURL(item.url); item.bitmap.close?.();
  renderGrid(); updateAll();
}
function updateCard(item) {
  if (!item.el) return;
  const st = $('.st', item.el), n = item.matches.filter(m => !item.off.has(m.key)).length;
  st.className = 'st';
  if (item.status === 'scanning') { st.textContent = t('scanning'); st.classList.add('busy'); }
  else if (item.status === 'queued') st.textContent = t('queued');
  else if (item.status === 'error') { st.textContent = t('scanError'); st.classList.add('err'); }
  else if (n) { st.textContent = tn('rep', n); st.classList.add('ok'); }
  else if (!$('#find').value.trim()) st.textContent = tn('words', item.lines.reduce((a, l) => a + l.words.length, 0));
  else { st.textContent = t('noMatch'); st.classList.add('none'); }
}
function setProgress(done, total) {
  const p = $('#progress'); p.hidden = !total; $('div', p).style.width = total ? `${done / total * 100}%` : '0';
}
function updateSummary() {
  const items = state.items, ready = items.filter(i => i.status === 'ready' || i.status === 'error');
  let imgs = 0, total = 0;
  items.forEach(i => { const n = i.matches.filter(m => !i.off.has(m.key)).length; if (n) imgs++; total += n; });
  const s = $('#summary'); const q = $('#find').value.trim();
  s.innerHTML = '';
  const b = document.createElement('span'); b.textContent = tn('img', items.length); s.append(b);
  const m = document.createElement('span'); m.className = 'muted';
  m.textContent = ready.length < items.length ? ' · ' + t('analyzing', { done: ready.length, total: items.length })
    : (q || total) ? ` · ${tn('rep', total)} ${t('inWord')} ${tn('img', imgs)}` : ' · ' + t('typeToFind');
  s.append(m);
  $('#dlzip').disabled = !items.length || !total || ready.length < items.length;
  const hint = $('#hint');
  hint.hidden = !(q && ready.length === items.length && items.length && !total);
  hint.textContent = t('hint');
}
function refresh() {
  const o = readOpts();
  state.items.forEach(i => recompute(i, o));
  updateAll();
}
function updateAll(only) {
  (only ? [only] : state.items).forEach(updateCard);
  updateSummary();
  if ($('#viewer').open) renderViewer();
}

/* ------------------------------------------------------------------ zones manuelles */
let zoneSeq = 1;
function recompute(item, o) {
  item.matches = [...findInItem(item, o), ...item.manual.map(z => zoneMatch(item, z))];
}
function zoneMatch(item, z) {
  return { box: z.box, text: z.text || 'Hxg', ctx: z.text || '(zone manuelle)', key: 'z' + z.id, lineIdx: 1e6 + z.id, seg: manualSeg(item, z.box), manual: true, zid: z.id, rep: z.rep };
}
/* Suite de la ligne pour une zone dessinée à la main : mots OCR voisins sur la même ligne visuelle. */
function manualSeg(item, box) {
  const bh = box.y1 - box.y0, cy = (box.y0 + box.y1) / 2, ws = [];
  for (const l of item.lines) for (const w of l.words) if (Math.abs((w.box.y0 + w.box.y1) / 2 - cy) < bh * 0.6 && w.box.x0 >= box.x1 - 2) ws.push(w);
  ws.sort((a, b) => a.box.x0 - b.box.x0);
  const seg = { start: box.x1, x1: box.x1, y0: box.y0, y1: box.y1, next: Infinity };
  let prev = box.x1, first = true;
  for (const w of ws) {
    if (w.box.x0 - prev > bh * 1.6) { seg.next = w.box.x0; break; }
    if (first) { seg.start = w.box.x0; first = false; }
    seg.x1 = Math.max(seg.x1, w.box.x1); seg.y0 = Math.min(seg.y0, w.box.y0); seg.y1 = Math.max(seg.y1, w.box.y1); prev = w.box.x1;
  }
  return seg;
}
/* Rétrécit la sélection à l'encre réelle (plus précis que le tracé à la souris). */
function tightInk(item, r) {
  const x = clamp(Math.floor(r.x0), 0, item.w - 1), y = clamp(Math.floor(r.y0), 0, item.h - 1);
  const w = clamp(Math.ceil(r.x1), x + 1, item.w) - x, h = clamp(Math.ceil(r.y1), y + 1, item.h) - y;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(item.bitmap, x, y, w, h, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data, ring = [];
  const at = (i, j) => { const k = (j * w + i) * 4; return [d[k], d[k + 1], d[k + 2], d[k + 3]]; };
  for (let i = 0; i < w; i++) ring.push(at(i, 0), at(i, h - 1));
  for (let j = 0; j < h; j++) ring.push(at(0, j), at(w - 1, j));
  const bg = [0, 1, 2, 3].map(k => median(ring.map(p => p[k])));
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (cdist(at(i, j), bg) > 45) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
  c.width = c.height = 0;
  if (x1 < 0) return { x0: x, y0: y, x1: x + w, y1: y + h };
  return { x0: x + x0, y0: y + y0, x1: x + x1 + 1, y1: y + y1 + 1 };
}
/* OCR d'une zone (ligne unique, agrandie) : sert à calibrer la taille/graisse de la police. */
async function ocrCrop(item, box) {
  try {
    while (scanning) await new Promise(r => setTimeout(r, 200));
    const cfg = ocrCfg(), [worker] = await ensureWorkers(cfg, 1);
    const sx = clamp(Math.floor(box.x0), 0, item.w - 1), sy = clamp(Math.floor(box.y0), 0, item.h - 1);
    const sw = clamp(Math.ceil(box.x1), sx + 1, item.w) - sx, sh = clamp(Math.ceil(box.y1), sy + 1, item.h) - sy;
    const s = clamp(60 / sh, 1, 5), pad = Math.round(sh * s * 0.5) + 8, c = document.createElement('canvas');
    c.width = Math.round(sw * s) + 2 * pad; c.height = Math.round(sh * s) + 2 * pad;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(item.bitmap, sx, sy, 1, 1, 0, 0, 1, 1);               // couleur de fond ≈ pixel du coin
    const px = x.getImageData(0, 0, 1, 1).data;
    x.fillStyle = `rgb(${px[0]},${px[1]},${px[2]})`; x.fillRect(0, 0, c.width, c.height);
    x.imageSmoothingQuality = 'high'; x.drawImage(item.bitmap, sx, sy, sw, sh, pad, pad, c.width - 2 * pad, c.height - 2 * pad);
    await worker.setParameters({ tessedit_pageseg_mode: '7' });
    const { data } = await worker.recognize(c);
    await worker.setParameters({ tessedit_pageseg_mode: cfg.psm });
    return (data.text || '').replace(/\s+/g, ' ').trim();
  } catch (e) { console.warn('OCR de zone impossible', e); return ''; }
}
async function addZone(item, rect) {
  const z = { id: zoneSeq++, box: tightInk(item, rect), text: '', rep: '' };
  item.manual.push(z); recompute(item, readOpts()); updateAll(item);
  z.text = await ocrCrop(item, z.box);
  if (item.manual.includes(z)) { recompute(item, readOpts()); updateAll(item); }
}
function removeZone(item, id) {
  item.manual = item.manual.filter(z => z.id !== id); item.off.delete('z' + id);
  recompute(item, readOpts()); updateAll(item);
}
/* Recopie les zones de l'image courante sur les autres images de même proportions (échelle adaptée). */
function copyZones() {
  const src = cur(); if (!src || !src.manual.length) return;
  let n = 0;
  for (const it of state.items) {
    if (it === src || Math.abs(it.w / it.h - src.w / src.h) > 0.01 * src.w / src.h) continue;
    const k = it.w / src.w;
    for (const z of src.manual) {
      const box = { x0: z.box.x0 * k, x1: z.box.x1 * k, y0: z.box.y0 * k, y1: z.box.y1 * k };
      if (it.manual.some(q => Math.abs(q.box.x0 - box.x0) < 2 && Math.abs(q.box.y0 - box.y0) < 2)) continue;
      it.manual.push({ id: zoneSeq++, box, text: z.text, rep: z.rep }); n++;
    }
    recompute(it, readOpts());
  }
  toast(n ? t('zonesCopied', { n }) : t('zonesNone'));
  updateAll();
}

/* ------------------------------------------------------------------ visionneuse */
const cur = () => state.items[state.view];
function openViewer(idx) {
  state.view = idx; state.beforeDrawn = null;
  if (!$('#viewer').open) $('#viewer').showModal();
  renderViewer(true);
}
function renderViewer(full) {
  const item = cur(); if (!item) return;
  const o = readOpts(), v = $('#viewer');
  $('#vname').textContent = item.name;
  $('#vinfo').textContent = `${item.w}×${item.h}`;
  const frame = $('#frame');
  fitFrame();
  const cb = $('#cBefore');
  if (state.beforeDrawn !== item.id) {
    cb.width = item.w; cb.height = item.h; cb.getContext('2d').drawImage(item.bitmap, 0, 0); state.beforeDrawn = item.id;
  }
  const active = item.matches.filter(m => !item.off.has(m.key));
  renderItem(item, item.matches, o, $('#cAfter'));
  $('#busy').hidden = item.status === 'ready' || item.status === 'error';
  // modes
  const split = +$('#vsplit').value;
  const p = state.mode === 'before' ? 100 : state.mode === 'split' ? split : 0;
  cb.style.clipPath = `inset(0 ${100 - p}% 0 0)`;
  $('#vsplit').hidden = state.mode !== 'split';
  v.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', b.dataset.mode === state.mode));
  // overlays
  const ov = $('#overlay'); ov.textContent = ''; ov.classList.toggle('draw', state.draw);
  $('#vdraw').classList.toggle('on', state.draw); $('#drawhint').hidden = !state.draw; $('#vcopy').hidden = !item.manual.length;
  const pc = (x, tot) => `${x / tot * 100}%`;
  const place = (d, b) => { d.style.left = pc(b.x0, item.w); d.style.top = pc(b.y0, item.h); d.style.width = pc(b.x1 - b.x0, item.w); d.style.height = pc(b.y1 - b.y0, item.h); };
  if ($('#showwords').checked) for (const l of item.lines) for (const w of l.words) {
    const d = document.createElement('div'); d.className = 'wd'; d.title = `${w.text} (${Math.round(w.conf)} %)`; place(d, w.box); ov.appendChild(d);
  }
  if (state.mode !== 'after') item.matches.forEach(m => {
    const d = document.createElement('div'); d.className = 'mbox' + (m.manual ? ' man' : '') + (item.off.has(m.key) ? ' off' : ''); place(d, m.box);
    d.title = t('matchTip', { text: m.text, action: t(item.off.has(m.key) ? 'include' : 'exclude') });
    d.addEventListener('click', () => toggleMatch(item, m)); ov.appendChild(d);
  });
  // liste
  const list = $('#vlist'); list.textContent = '';
  item.matches.forEach(m => {
    const li = document.createElement('li'), lb = document.createElement('label'), cbx = document.createElement('input');
    cbx.type = 'checkbox'; cbx.checked = !item.off.has(m.key); cbx.addEventListener('change', () => toggleMatch(item, m));
    const txt = document.createElement('span'); txt.textContent = m.text;
    const c = document.createElement('span'); c.className = 'ctx'; c.textContent = m.manual && !m.text.trim() ? t('zoneLabel') : m.ctx; txt.append(c);
    lb.append(cbx, txt); li.append(lb);
    if (m.manual) {
      lb.classList.add('man');
      const row = document.createElement('div'); row.className = 'zrow';
      const inp = document.createElement('input'); inp.type = 'text'; inp.placeholder = t('zonePh'); inp.value = m.rep || '';
      inp.addEventListener('input', debounce(() => { const z = item.manual.find(q => q.id === m.zid); if (z) { z.rep = inp.value; recompute(item, readOpts()); renderItem(item, item.matches, readOpts(), $('#cAfter')); } }, 150));
      const del = document.createElement('button'); del.className = 'btn small ghost'; del.textContent = '✕'; del.title = t('zoneRemove');
      del.onclick = () => removeZone(item, m.zid);
      row.append(inp, del); li.append(row);
    }
    list.append(li);
  });
  $('#vcount').textContent = `(${active.length}/${item.matches.length})`;
  $('#vdl').disabled = !active.length;
  $('#vprev').disabled = state.view <= 0; $('#vnext').disabled = state.view >= state.items.length - 1;
}
function fitFrame() {
  const item = cur(); if (!item) return;
  const st = $('#stage'), aw = st.clientWidth - 24, ah = st.clientHeight - 24;
  const k = state.zoomActual ? 1 : Math.min(aw / item.w, ah / item.h, 4);
  const f = $('#frame'); f.style.width = item.w * k + 'px'; f.style.height = item.h * k + 'px';
  $('#vzoom').textContent = state.zoomActual ? t('fit') : '100 %';
}
function toggleMatch(item, m) {
  item.off.has(m.key) ? item.off.delete(m.key) : item.off.add(m.key);
  updateAll(item);
}
function stepViewer(d) { const n = state.view + d; if (n >= 0 && n < state.items.length) openViewer(n); }

/* ------------------------------------------------------------------ export */
function outMime(item, o) {
  if (o.outfmt !== 'same') return o.outfmt;
  return OUT_EXT[item.type] ? item.type : 'image/png';
}
function outName(item, mime, o, converted) {
  const m = item.name.match(/^(.*?)(\.[^./]*)?$/);
  const ext = converted ? '.' + OUT_EXT[mime] : (m[2] || '.' + OUT_EXT[mime]);
  return m[1] + o.suffix + ext;
}
async function exportCanvas(item, o) {
  const mime = outMime(item, o);
  const c = document.createElement('canvas');
  renderItem(item, item.matches, o, c);
  if (mime === 'image/jpeg') { // pas de transparence en JPEG : fond blanc
    const f = document.createElement('canvas'); f.width = c.width; f.height = c.height;
    const x = f.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, f.width, f.height); x.drawImage(c, 0, 0);
    return { blob: await canvasToBlob(f, mime, o.quality), mime };
  }
  return { blob: await canvasToBlob(c, mime, o.quality), mime };
}
async function exportZip() {
  const o = readOpts(), btn = $('#dlzip'), label = btn.textContent;
  btn.disabled = true;
  try {
    const zip = new JSZip(); let k = 0;
    for (const item of state.items) {
      btn.textContent = t('exporting', { i: ++k, n: state.items.length });
      await new Promise(r => setTimeout(r));
      const active = item.matches.filter(m => !item.off.has(m.key));
      if (!active.length) { if (o.keepAll) zip.file(outName(item, item.type, o, false), item.blob); continue; }
      const { blob, mime } = await exportCanvas(item, o);
      zip.file(outName(item, mime, o, mime !== item.type), blob);
    }
    btn.textContent = t('compressing');
    download(await zip.generateAsync({ type: 'blob', compression: 'STORE' }), 'images-modifiees.zip');
  } catch (e) { console.error(e); toast(t('exportFail') + e.message, 7000); }
  btn.textContent = label; updateSummary();
}
async function exportCurrent() {
  const item = cur(), o = readOpts(); if (!item) return;
  const { blob, mime } = await exportCanvas(item, o);
  download(blob, outName(item, mime, o, mime !== item.type));
}

/* ------------------------------------------------------------------ événements */
const live = debounce(refresh, 120);
['find', 'replace', 'cs', 'whole', 'fuzzy', 'font', 'weight', 'italic', 'size', 'fit', 'align', 'autocolor', 'color', 'pad']
  .forEach(id => $('#' + id).addEventListener('input', live));
$('#size').addEventListener('input', e => ($('#sizeOut').textContent = e.target.value + ' %'));
$('#pad').addEventListener('input', e => ($('#padOut').textContent = e.target.value + ' %'));
$('#quality').addEventListener('input', e => ($('#qOut').textContent = e.target.value));
$('#autocolor').addEventListener('input', e => ($('#color').disabled = e.target.checked));
['lang', 'psm', 'scale'].forEach(id => $('#' + id).addEventListener('change', () => { if (state.items.length) scanAll(); }));

$('#fontfile').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const name = 'Custom' + Date.now();
    const ff = new FontFace(name, await f.arrayBuffer()); await ff.load(); document.fonts.add(ff);
    const opt = new Option(f.name.replace(/\.[^.]+$/, ''), `'${name}', sans-serif`);
    $('#font').add(opt); $('#font').value = opt.value; refresh();
  } catch (err) { toast(t('fontBad')); }
  e.target.value = '';
});

$('#pick').onclick = () => $('#files').click();
$('#pickdir').onclick = () => $('#dir').click();
$('#files').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
$('#dir').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
$('#clear').onclick = () => { state.items.forEach(i => URL.revokeObjectURL(i.url)); state.items = []; renderGrid(); updateAll(); };
$('#dlzip').onclick = exportZip;

let dragDepth = 0;
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', e => { if (hasFiles(e)) { e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); } });
addEventListener('dragleave', e => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging'); addFiles(e.dataTransfer.files); });
addEventListener('paste', e => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) addFiles(fs.map((f, i) => (f.name && f.name !== 'image.png') ? f : new File([f], `collage-${Date.now()}-${i}.png`, { type: f.type }))); });

$('#vclose').onclick = () => $('#viewer').close();
$('#vprev').onclick = () => stepViewer(-1);
$('#vnext').onclick = () => stepViewer(1);
$('#vdl').onclick = exportCurrent;
$('#vzoom').onclick = () => { state.zoomActual = !state.zoomActual; fitFrame(); };
$('#showwords').onchange = () => renderViewer();
$('#vsplit').oninput = () => renderViewer();
document.querySelectorAll('.seg button').forEach(b => (b.onclick = () => { state.mode = b.dataset.mode; renderViewer(); }));
document.addEventListener('keydown', e => {
  if (!$('#viewer').open || e.target.matches('input[type=text]')) return;
  if (e.key === 'ArrowLeft') stepViewer(-1); else if (e.key === 'ArrowRight') stepViewer(1);
});
$('#viewer').addEventListener('click', e => { if (e.target === $('#viewer')) $('#viewer').close(); });
addEventListener('resize', debounce(() => { if ($('#viewer').open) fitFrame(); }, 80));


/* Dessin d'une zone à la souris / au doigt sur l'image. */
(() => {
  const ov = $('#overlay'); let start = null, sel = null;
  const pos = e => { const r = ov.getBoundingClientRect(); return { x: clamp(e.clientX - r.left, 0, r.width), y: clamp(e.clientY - r.top, 0, r.height), r }; };
  ov.addEventListener('pointerdown', e => {
    if (!state.draw || e.button !== 0) return;
    e.preventDefault(); ov.setPointerCapture(e.pointerId);
    start = pos(e); sel = document.createElement('div'); sel.className = 'sel'; ov.appendChild(sel);
  });
  ov.addEventListener('pointermove', e => {
    if (!start) return;
    const p = pos(e);
    Object.assign(sel.style, { left: Math.min(start.x, p.x) + 'px', top: Math.min(start.y, p.y) + 'px', width: Math.abs(p.x - start.x) + 'px', height: Math.abs(p.y - start.y) + 'px' });
  });
  const end = e => {
    if (!start) return;
    const p = pos(e), item = cur(), k = item.w / p.r.width; // pixels image par pixel écran
    const rect = { x0: Math.min(start.x, p.x) * k, y0: Math.min(start.y, p.y) * k, x1: Math.max(start.x, p.x) * k, y1: Math.max(start.y, p.y) * k };
    sel.remove(); start = sel = null;
    if (rect.x1 - rect.x0 >= 4 && rect.y1 - rect.y0 >= 4) addZone(item, rect);
  };
  ov.addEventListener('pointerup', end);
  ov.addEventListener('pointercancel', () => { if (sel) sel.remove(); start = sel = null; });
  $('#vdraw').onclick = () => { state.draw = !state.draw; if (state.draw && state.mode === 'after') state.mode = 'before'; renderViewer(); };
  $('#vcopy').onclick = copyZones;
})();

applyI18n();
$('#uilang').addEventListener('change', e => { setLangPref(e.target.value); renderGrid(); updateAll(); });
updateSummary();
window.__app = { state, readOpts, findInItem, scanAll, addZone }; // pratique pour le débogage / les tests
