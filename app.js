/* Карта глибин Хмельниччини — офлайн-застосунок для рибалки (PWA). */
'use strict';
{
const VERSION = '8.3.2';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (n, d = 1) => Number.isFinite(n) ? n.toFixed(d).replace('.', ',') : '—';
const toast = (t, ms = 2800) => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), ms); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
/* ---------- доступ за паролем: дані карти зашифровані, ключ відкривається паролем ---------- */
let DK = null;
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function getBuf(u) {
  const r = await fetch(u + '.x?v=' + VERSION); if (!r.ok) throw new Error('nofile ' + u);
  const b = new Uint8Array(await r.arrayBuffer());
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, DK, b.slice(12));
}
const getJSON = async u => u.startsWith('data/') ? JSON.parse(new TextDecoder().decode(await getBuf(u))) : (await fetch(u)).json();
async function tryPw(pw) {
  const K = await (await fetch('keys.json')).json(), enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(pw.trim()), 'PBKDF2', false, ['deriveKey']);
  for (const e of K.k) {
    try {
      const kek = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(e.s), iterations: K.it, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(e.i) }, kek, b64(e.c));
      DK = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
      await db.set('dk', raw); return true;
    } catch {}
  }
  return false;
}
function lockScreen(msg) {
  return new Promise(ok => {
    const d = document.createElement('div'); d.id = 'lock';
    d.innerHTML = `<form><b>Карта глибин</b><p>Застосунок лише для запрошених. Введіть пароль або відкрийте посилання-запрошення, яке вам надіслали.</p>
      <input type="password" name="pw" autocomplete="current-password" placeholder="Пароль" required><p class="err">${msg || ''}</p><button class="btn p" type="submit">Відкрити</button></form>`;
    document.body.appendChild(d); $('#load')?.classList.add('hide');
    d.querySelector('form').onsubmit = e => { e.preventDefault(); const v = new FormData(e.target).get('pw'); d.remove(); $('#load')?.classList.remove('hide'); ok(String(v || '')); };
    setTimeout(() => d.querySelector('input').focus(), 50);
  });
}
async function unlock() {
  try { const raw = await db.get('dk'); if (raw) { DK = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']); await getBuf('data/areas.json'); return; } } catch { DK = null; }
  const h = new URLSearchParams(location.hash.slice(1)); let pw = h.get('p'), msg = '';
  if (h.get('c')) await db.set('regcode', h.get('c')).catch(() => {});
  if (pw || h.get('c')) history.replaceState(null, '', location.pathname);
  for (;;) {
    if (pw) { try { if (await tryPw(pw)) return; msg = 'Невірний пароль'; } catch { msg = 'Немає інтернету. Перший вхід потребує інтернету.'; } }
    pw = await lockScreen(msg);
  }
}

/* ---------- сховище ---------- */
const db = {
  h: null,
  open() { return this.h || (this.h = new Promise((ok, no) => { const r = indexedDB.open('karta-glybyn', 2); r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('pts')) d.createObjectStore('pts', { keyPath: 'id', autoIncrement: true }); if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })); },
  async tx(store, mode, fn) { const d = await this.open(); return new Promise((ok, no) => { const t = d.transaction(store, mode); const res = fn(t.objectStore(store)); t.oncomplete = () => ok(res && 'result' in res ? res.result : undefined); t.onerror = () => no(t.error); }); },
  get: k => db.tx('kv', 'readonly', s => s.get(k)),
  set: (k, v) => db.tx('kv', 'readwrite', s => s.put(v, k)),
  all: () => db.tx('pts', 'readonly', s => s.getAll()),
  add: p => db.tx('pts', 'readwrite', s => s.add(p)),
  addMany: arr => db.tx('pts', 'readwrite', s => { arr.forEach(p => s.add(p)); }),
  put: p => db.tx('pts', 'readwrite', s => s.put(p)),
  del: id => db.tx('pts', 'readwrite', s => s.delete(id)),
};

/* ---------- налаштування ---------- */
const MT = {
  fish:  { name: 'Рибне місце',        color: '#d6127e', hint: 'де клює, яка риба' },
  spot:  { name: 'Точка ловлі',         color: '#e8590c', hint: 'звідки ловити, куди закидати' },
  depth: { name: 'Глибина з ехолота',   color: '#1864ab', hint: 'заміряна глибина уточнює карту' },
  pit:   { name: 'Яма',                 color: '#6741d9', hint: 'заглиблення на дні, де стоїть риба' },
  edge:  { name: 'Бровка',              color: '#f59f00', hint: 'перепад глибини, край русла' },
  stone: { name: 'Камінь',              color: '#868e96', hint: 'каміння, кам\'янисте дно' },
  bush:  { name: 'Кущі / коряжник',     color: '#2b8a3e', hint: 'затоплені кущі, дерева, коряги' },
  snag:  { name: 'Корч / зачеп',        color: '#343a40', hint: 'небезпечне для снастей місце' },
};
const ALLMT = () => Object.fromEntries(Object.keys(MT).map(k => [k, true]));
const PAL = {
  chart:    { name: 'Як на картах глибин (плавна)', smooth: [[0, '#e11400'], [2, '#eb3200'], [4, '#f56400'], [6, '#fa8c00'], [8, '#faaa14'], [10, '#f8c332'], [12, '#f5d264'], [14, '#f3e196'], [16, '#f0ebb9'], [18, '#ebf2d7'], [20, '#d7f0eb'], [22, '#bee6f5'], [25, '#a0cdf5'], [28, '#82aff0'], [31, '#6496f0'], [34, '#3c78eb'], [37, '#1e5ae1'], [40, '#0f41d2'], [45, '#0a2daa'], [55, '#051978']] },
  lowrance: { name: 'Ехолот (Lowrance)', c: ['#d9230f', '#f2541b', '#f7931e', '#fcc419', '#e9e93a', '#a9e34b', '#51cf66', '#20c997', '#22b8cf', '#4dabf7', '#339af0', '#1c7ed6', '#1864ab', '#3b5bdb', '#364fc7', '#2b2a8c'] },
  blue:     { name: 'Синя', c: ['#e3f5fa', '#c5e8f3', '#a3d7ea', '#7fc4df', '#5bb0d2', '#3f99c2', '#2b82b0', '#1e6c9c', '#155886', '#0e4670', '#09355a', '#062646'] },
  warm:     { name: 'Помаранчево-червона', c: ['#fff3bf', '#ffe066', '#fcc419', '#fab005', '#fd7e14', '#f76707', '#e8590c', '#e03131', '#c92a2a', '#a61e4d', '#862e9c', '#5f3dc4'] },
  rainbow:  { name: 'Веселка', c: ['#e64980', '#f03e3e', '#fd7e14', '#fab005', '#94d82d', '#40c057', '#12b886', '#15aabf', '#228be6', '#4c6ef5', '#7048e8', '#ae3ec9'] },
};
const DEF_SHOW = () => ({ areas: {}, depth: true, iso: true, roads: true, places: true, poi: true, rus: true, brov: true, pits: true, legend: false, dnums: true, marks: ALLMT() });
const S = { water: true, drops: {}, levels: {}, base: 'sat', pal: 'chart', palV: 2, view: null, satZ: 0, show: DEF_SHOW() };
const saveS = () => db.set('settings', S).catch(() => {});

/* ---------- карта ---------- */
const map = L.map('map', { zoomControl: false, attributionControl: true, preferCanvas: true, maxZoom: 18, minZoom: 8, rotate: true, touchRotate: true, shiftKeyRotate: true, rotateControl: false, bearing: 0 });
/* компас: показує північ; торкання повертає північ угору; кнопки — поворот на ПК */
const Compass = L.Control.extend({
  options: { position: 'topright' },
  onAdd() {
    const d = L.DomUtil.create('div', 'compass');
    d.innerHTML = '<button class="cmp" aria-label="Північ угору"><svg viewBox="0 0 40 40"><g class="needle"><path d="M20 4l6 16h-12z" fill="#e03131"/><path d="M20 36l6-16h-12z" fill="#f1f3f5" stroke="#868e96" stroke-width="1"/><text x="20" y="15.5" text-anchor="middle" font-size="8" font-weight="800" fill="#fff">N</text></g></svg></button><div class="rot"><button data-r="-20" aria-label="Повернути проти годинникової">⟲</button><button data-r="20" aria-label="Повернути за годинниковою">⟳</button></div>';
    L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
    d.querySelector('.cmp').onclick = () => { map.setBearing(0); };
    d.querySelectorAll('[data-r]').forEach(b => b.onclick = () => map.setBearing((map.getBearing() + +b.dataset.r + 360) % 360));
    this.needle = d.querySelector('.needle');
    map.on('rotate', () => this.sync()); this.sync();
    return d;
  },
  sync() { if (this.needle) this.needle.setAttribute('transform', `rotate(${-map.getBearing()} 20 20)`); },
});
new Compass().addTo(map);
map.attributionControl.setPrefix(false);
L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
// шари карти обертаються разом із картою (rotatePane), підписи лишаються рівними (norotatePane)
[['relief', 150], ['depth', 300], ['iso', 350], ['roads', 380]].forEach(([n, z]) => map.createPane(n, map.getPane('rotatePane')).style.zIndex = z);
map.createPane('labels', map.getPane('norotatePane')).style.zIndex = 620;
map.getPane('labels').style.pointerEvents = 'none';
const isoRenderer = L.canvas({ pane: 'iso', padding: 0.2, tolerance: 0 });
const roadRenderer = L.canvas({ pane: 'roads', padding: 0.2 });
const bandRenderer = L.canvas({ pane: 'depth', padding: 0.2 });
const ptRenderer = L.canvas({ padding: 0.2 });
map.createPane('rel', map.getPane('rotatePane')).style.zIndex = 400;
for (const n of ['relief', 'depth', 'iso', 'roads', 'labels', 'rel']) map.getPane(n).style.pointerEvents = 'none';
const relRenderer = L.canvas({ pane: 'rel', padding: 0.2 });
const SAT_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
let baseLayer = null;

/* ---------- кольори глибин (смуги, як на ехолоті) ---------- */
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function bandColors(bands) { const p = PAL[S.pal] || PAL.chart, n = bands.length; if (p.smooth) return bands.map((b, i) => rgbHex(smoothCol(p, i + 1 < n ? (b + bands[i + 1]) / 2 : b + 2))); return bands.map((_, i) => p.c[Math.round(i * (p.c.length - 1) / Math.max(1, n - 1))]); }
const rgbHex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
function smoothCol(p, d) { const st = p.smooth; if (d <= st[0][0]) return hex(st[0][1]); for (let i = 1; i < st.length; i++) if (d <= st[i][0]) { const [d0, c0] = st[i - 1], [d1, c1] = st[i], t = (d - d0) / (d1 - d0), a = hex(c0), b = hex(c1); return a.map((v, k) => v + (b[k] - v) * t); } return hex(st[st.length - 1][1]); }
// колір для будь-якої глибини: плавна палітра або смуги
function depthLUT(bands) { const p = PAL[S.pal] || PAL.chart, L = new Uint8ClampedArray(801 * 3); if (p.smooth) { for (let i = 0; i <= 800; i++) L.set(smoothCol(p, i / 10), i * 3); } else { const cols = bandColors(bands).map(hex); for (let i = 0; i <= 800; i++) L.set(cols[bandOf(bands, i / 10)], i * 3); } return L; }
function bandOf(bands, d) { let i = 0; while (i + 1 < bands.length && d >= bands[i + 1]) i++; return i; }

/* ---------- водойми ---------- */
async function loadImg(u) {
  const blob = u.startsWith('data/') ? new Blob([await getBuf(u)]) : await (await fetch(u)).blob();
  if (window.createImageBitmap) { try { return await createImageBitmap(blob); } catch {} }
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(blob); });
}
const merc = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
let AREAS = [];
class Area {
  constructor(cfg) { Object.assign(this, cfg); this.LL = L.latLngBounds([cfg.bounds.s, cfg.bounds.w], [cfg.bounds.n, cfg.bounds.e]); this.layers = []; }
  get level() { return this.levelCfg ? (S.levels[this.id] ?? this.levelCfg.npu) : null; }
  async load() {
    const base = 'data/' + this.id + '/';
    this.relief = L.imageOverlay(URL.createObjectURL(new Blob([await getBuf(base + 'relief.jpg')], { type: 'image/jpeg' })), this.LL, { pane: 'relief', interactive: false });
    if (this.kind === 'raster') {
      const m = await getJSON(base + 'meta.json'); this.W = m.w; this.H = m.h;
      if (m.bounds) { this.bounds = m.bounds; this.LL = L.latLngBounds([m.bounds.s, m.bounds.w], [m.bounds.n, m.bounds.e]); }
      this.mN = merc(this.bounds.n); this.mS = merc(this.bounds.s);
      const img = await loadImg(base + 'dno.png');
      const c = document.createElement('canvas'); c.width = this.W; c.height = this.H;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, this.W, this.H).data;
      this.dno = new Float32Array(this.W * this.H);
      this.wn = new Float32Array(this.W * this.H);
      for (let i = 0, j = 0; i < this.dno.length; i++, j += 4) { const w = px[j + 2]; this.dno[i] = w > 0 ? (px[j] * 256 + px[j + 1]) / 10 + 40 : NaN; this.wn[i] = w > 0 ? 70 + w / 5 : 0; }
      this.pm = (this.bounds.e - this.bounds.w) / this.W * 111320 * Math.cos((this.bounds.n + this.bounds.s) / 2 * Math.PI / 180);
      // детальні растри (~6 м) там, де є детальні карти глибин
      this.det = [];
      try {
        for (const d of await getJSON(base + 'detail.json')) {
          const im = await loadImg(base + d.id + '.png'), c = document.createElement('canvas'); c.width = d.w; c.height = d.h;
          const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const px = g.getImageData(0, 0, d.w, d.h).data;
          const dn = new Float32Array(d.w * d.h); for (let i = 0, j = 0; i < dn.length; i++, j += 4) dn[i] = px[j + 2] > 0 ? (px[j] * 256 + px[j + 1]) / 10 + 40 : NaN;
          const p = { ...d, dno: dn, W: d.w, H: d.h, LL: L.latLngBounds([d.bounds.s, d.bounds.w], [d.bounds.n, d.bounds.e]), mN: merc(d.bounds.n), mS: merc(d.bounds.s) };
          p.pm = (d.bounds.e - d.bounds.w) / d.w * 111320 * Math.cos((d.bounds.n + d.bounds.s) / 2 * Math.PI / 180);
          this.det.push(p);
        }
        this.isoD = L.geoJSON(await getJSON(base + 'izobaty_det.json'), { renderer: isoRenderer, interactive: false, style: f => this.isoStyle(f, true) });
      } catch (e) { this.det = this.det || []; }
      const isoAll = await getJSON(base + 'izobaty.json');
      if (this.det?.length) isoAll.features = isoAll.features.filter(f => { const c = f.geometry.coordinates, q = c[c.length >> 1]; return !this.det.some(p => p.LL.contains([q[1], q[0]]) && this.detAt(q[1], q[0]) === this.detAt(q[1], q[0])); });
      // ізобати діляться на шари за кроком: дрібніші додаються лише при наближенні (менше роботи при перегляді)
      const cls = f => { const d = 121 - f.properties.e; return d % 10 === 0 ? 10 : d % 2 === 0 ? 2 : 1; };
      this.isoL = [10, 2, 1].map(k => L.geoJSON({ type: 'FeatureCollection', features: isoAll.features.filter(f => cls(f) === k) }, { renderer: isoRenderer, interactive: false, style: f => this.isoStyle(f) }));
      this.iso = L.featureGroup(this.isoL);
    } else {
      const z = await getJSON(base + 'zony.json');
      try { this.waters = await getJSON(base + 'waters.json'); } catch { this.waters = []; }
      this.zones = z.features.map(f => ({ d: f.properties.d, w: f.properties.w, polys: f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates, bb: bbox(f.geometry) }));
      this.bandLayer = L.geoJSON(z, { renderer: bandRenderer, interactive: false, style: f => this.bandStyle(f) });
    }
    try { this.rel = await getJSON(base + 'rel.json'); } catch { this.rel = null; }
    this.buildRel();
  }
  bandStyle(f) {
    const cols = bandColors(this.bands), p = f.properties, drop = S.drops[p.w] || 0, base = p.d - drop, k = (this.cKw && this.cKw[p.w]) || 1;
    const wet = (p.d + 0.25) * k - drop; if (!(wet > 0)) return { fillOpacity: 0, opacity: 0, weight: 0 };
    const dd = Math.max(0, wet - 0.25);
    const P = PAL[S.pal] || PAL.chart, bi = bandOf(this.bands, p.d + 0.01), bw = (this.bands[bi + 1] ?? p.d + 1) - this.bands[bi];
    const fc = P.smooth ? rgbHex(smoothCol(P, dd + bw * k / 2)) : cols[bandOf(this.bands, dd + 0.01)];
    return { fillColor: fc, fillOpacity: 0.92, color: '#111', weight: base === 0 ? 0.9 : 0.6, opacity: base === 0 ? 0.75 : 0.55 };
  }
  buildRel() {
    this.relL = { rus: L.layerGroup(), brov: L.layerGroup(), sch: L.layerGroup(), pits: L.layerGroup() };
    if (!this.rel) return;
    for (const f of this.rel.features) {
      const k = f.properties.k, g = f.geometry;
      if (g.type === 'LineString') {
        const ll = g.coordinates.map(([x, y]) => [y, x]);
        if (k === 'rus') { L.polyline(ll, { renderer: relRenderer, color: '#fff', weight: 4.5, opacity: 0.8, interactive: false }).addTo(this.relL.rus); L.polyline(ll, { renderer: relRenderer, color: '#7048e8', weight: 2.2, opacity: 0.95, interactive: false }).addTo(this.relL.rus); }
        else if (k === 'brov') L.polyline(ll, { renderer: relRenderer, color: '#111', weight: 1.8, dashArray: '6 5', opacity: 0.85, interactive: false }).addTo(this.relL.brov);
        else L.polyline(ll, { renderer: relRenderer, color: '#343a40', weight: 1, dashArray: '2 4', opacity: 0.7, interactive: false }).addTo(this.relL.sch);
      } else {
        const [x, y] = g.coordinates, p = f.properties;
        const mk = L.marker([y, x], { icon: L.divIcon({ className: '', iconSize: [22, 22], iconAnchor: [11, 11], html: '<div class="pitm"></div>' }) }).addTo(this.relL.pits);
        mk.on('click', () => { const d = this.depthAt(y, x); L.popup().setLatLng([y, x]).setContent(`<div class="dpop"><b>Ймовірна яма</b>${Number.isFinite(d) ? ' ≈ ' + fmt(d) + ' м ±' + errPct(this, d, y, x) + '%' : ''}<br><span class="note">${esc(p.why)}. Розраховано, перевірте ехолотом.</span></div>`).openOn(map); });
      }
    }
  }
  toPx(lat, lon) { return [(lon - this.bounds.w) / (this.bounds.e - this.bounds.w) * this.W, (this.mN - merc(lat)) / (this.mN - this.mS) * this.H]; }
  bottomAt(lat, lon) {
    if (!this.dno) return NaN;
    let [x, y] = this.toPx(lat, lon); x -= 0.5; y -= 0.5;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0; let s = 0, w = 0;
    for (const [dx, dy, k] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
      const xx = x0 + dx, yy = y0 + dy; if (xx < 0 || yy < 0 || xx >= this.W || yy >= this.H) continue;
      const v = this.dno[yy * this.W + xx]; if (Number.isFinite(v)) { s += v * k; w += k; }
    }
    return w > 0.25 ? s / w : NaN;
  }
  modelDepth(lat, lon) {
    if (!this.LL.contains([lat, lon])) return NaN;
    if (this.kind === 'raster') { const b = this.bottomAt(lat, lon); if (!Number.isFinite(b)) return NaN; const [x, y] = this.toPx(lat, lon); const wn = this.wn[Math.floor(y) * this.W + Math.floor(x)] || 0; return Math.max(this.level, wn) - b; }
    let best = NaN, w = null;
    for (const z of this.zones) { if (lon < z.bb[0] || lon > z.bb[2] || lat < z.bb[1] || lat > z.bb[3]) continue; if (!(z.d > best) && Number.isFinite(best)) continue; if (z.polys.some(p => inPoly(p, lon, lat))) { best = z.d; w = z.w; } }
    this._w = w;
    return Number.isFinite(best) ? best + 0.25 - (S.drops[w] || 0) : NaN;
  }
  isoStyle(f, det) {
    if (det) {
      const d = this.level - f.properties.e, zm = map.getZoom(); if (d < 0.4) return { opacity: 0, weight: 0 };
      const near = (v, k) => Math.abs(v / k - Math.round(v / k)) < 0.03, major = near(d, 5);
      if (!(zm >= 16 || near(d, zm >= 15 ? 1 : 2.5))) return { opacity: 0, weight: 0 };
      return { color: '#111', weight: major ? 1.3 : 0.6, opacity: major ? 0.85 : 0.55 };
    }
    if (this.cK) {
      if (f._kv !== this.cVer) { const c = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates; let m = 0; for (const l of c) for (const q of [l[0], l[l.length >> 1], l[l.length - 1]]) m = Math.max(m, Math.abs(this.kAt(q[1], q[0]) - 1)); f._k = m; f._kv = this.cVer; }
      if (f._k > 0.04) return { opacity: 0, weight: 0 };
    }
    const d = this.level - f.properties.e, zm = map.getZoom();
    if (d < 0.5) return { opacity: 0, weight: 0 };
    const near = (v, k) => Math.abs(v / k - Math.round(v / k)) < 0.06;
    const major = near(d, 10);
    if (!major && !near(d, zm >= 16 ? 1 : 2) && !(d < 6 && zm >= 14)) return { opacity: 0, weight: 0 };
    return { color: '#0b2233', weight: major ? 1.6 : 0.7, opacity: major ? 0.85 : 0.45 };
  }
  async render() {
    if (this.kind !== 'raster') return;
    const W = this.W, H = this.H, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), im = g.createImageData(W, H), a = im.data, lvl = this.level, npu = this.levelCfg.npu, corr = this.corr || new Map();
    const LUT = depthLUT(this.bands), dno = this.dno, inv2pm = 1 / (2 * (this.pm || 25));
    const K = this.cK, gw = this.cGW, st = this.cStep || 8;
    // під детальними шарами основну сітку не малюємо там, де детальна карта показує сушу
    const hide = this.det?.length ? (this._hide || (this._hide = new Uint8Array(W * H))) : null;
    if (hide && !this._hideDone) for (const p of this.det || []) {
      const x0 = Math.max(0, Math.floor((p.bounds.w - this.bounds.w) / (this.bounds.e - this.bounds.w) * W)), x1 = Math.min(W - 1, Math.ceil((p.bounds.e - this.bounds.w) / (this.bounds.e - this.bounds.w) * W));
      const y0 = Math.max(0, Math.floor((this.mN - p.mN) / (this.mN - this.mS) * H)), y1 = Math.min(H - 1, Math.ceil((this.mN - p.mS) / (this.mN - this.mS) * H));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const lon = this.bounds.w + (x + 0.5) / W * (this.bounds.e - this.bounds.w), my = this.mN - (y + 0.5) / H * (this.mN - this.mS);
        const px = Math.floor((lon - p.bounds.w) / (p.bounds.e - p.bounds.w) * p.W), py = Math.floor((p.mN - my) / (p.mN - p.mS) * p.H);
        if (px >= 0 && py >= 0 && px < p.W && py < p.H) hide[y * W + x] = 1;
      }
    }
    if (hide) this._hideDone = true;
    if (!this._rx) { this._rx = new Int32Array(H * 2).fill(-1); for (let y = 0; y < H; y++) { let a0 = -1, a1 = -1; for (let x = 0; x < W; x++) if (this.dno[y * W + x] === this.dno[y * W + x]) { if (a0 < 0) a0 = x; a1 = x; } this._rx[2 * y] = a0; this._rx[2 * y + 1] = a1; } }
    for (let y = 0; y < H; y++) {
      const gy = y / st, y0 = gy | 0, fy = gy - y0, xa = this._rx[2 * y], xb = this._rx[2 * y + 1]; if (xa < 0) continue;
      for (let x = xa, i = y * W + xa; x <= xb; x++, i++) {
        let b = this.dno[i]; const wl = Math.max(lvl, this.wn[i]); if (!(b < wl + 3)) continue;
        if (hide && hide[i]) continue;
        if (K) { const S0 = Math.max(npu, this.wn[i]), D0 = S0 - b; if (D0 > 0) { const gx = x / st, x0 = gx | 0, fx = gx - x0, r0 = y0 * gw + x0, r1 = r0 + gw; const k = (K[r0] * (1 - fx) + K[r0 + 1] * fx) * (1 - fy) + (K[r1] * (1 - fx) + K[r1 + 1] * fx) * fy; b = S0 - Math.max(0.1, D0 * k + (corr.get(i) || 0)); } }
        if (!(b < wl)) continue;
        const k = Math.min(800, Math.floor((wl - b) * 10)) * 3, j = i * 4;
        // затінення крутих підводних схилів (як на картах глибин)
        const bl = dno[i - 1], br = dno[i + 1], bu = dno[i - W], bd = dno[i + W];
        const sl = (bl === bl && br === br && bu === bu && bd === bd) ? Math.hypot(br - bl, bd - bu) * inv2pm : 0, sh = 1 - Math.min(0.45, sl * 1.1);
        a[j] = LUT[k] * sh; a[j + 1] = LUT[k + 1] * sh; a[j + 2] = LUT[k + 2] * sh; a[j + 3] = 230;
      }
    }
    g.putImageData(im, 0, 0);
    const url = URL.createObjectURL(await new Promise(r => c.toBlob(r, 'image/png')));
    if (this.depthImg) { const old = this.depthImg._url; this.depthImg.setUrl(url); setTimeout(() => URL.revokeObjectURL(old), 3000); }
    else this.depthImg = L.imageOverlay(url, this.LL, { pane: 'depth', interactive: false });
    for (const p of this.det || []) await this.renderDet(p, LUT, lvl, npu, corr);
    this.iso?.setStyle(f => this.isoStyle(f)); this.isoD?.setStyle(f => this.isoStyle(f, true));
  }
  async renderDet(p, LUT, lvl, npu, corr) {
    const c = document.createElement('canvas'); c.width = p.W; c.height = p.H;
    const g = c.getContext('2d'), im = g.createImageData(p.W, p.H), a = im.data, dno = p.dno, W = p.W, inv2pm = 1 / (2 * p.pm);
    const K = this.cK, gw = this.cGW, st = this.cStep || 8;
    const mx = new Float32Array(p.W), my = new Float32Array(p.H);
    for (let x = 0; x < p.W; x++) mx[x] = (p.bounds.w + (x + 0.5) / p.W * (p.bounds.e - p.bounds.w) - this.bounds.w) / (this.bounds.e - this.bounds.w) * this.W;
    for (let y = 0; y < p.H; y++) my[y] = (this.mN - (p.mN - (y + 0.5) / p.H * (p.mN - p.mS))) / (this.mN - this.mS) * this.H;
    for (let y = 0, i = 0; y < p.H; y++) for (let x = 0; x < W; x++, i++) {
      let b = dno[i]; if (b !== b) continue;
      const X = mx[x], Y = my[y], mi = Math.floor(Y) * this.W + Math.floor(X), wn = this.wn[mi] || 0, wl = Math.max(lvl, wn), S0 = Math.max(npu, wn);
      if (K) { const D0 = S0 - b; if (D0 > 0) { const gx = X / st, gy = Y / st, x0 = gx | 0, y0 = gy | 0, fx = gx - x0, fy = gy - y0, r0 = y0 * gw + x0, r1 = r0 + gw; const k = (K[r0] * (1 - fx) + K[r0 + 1] * fx) * (1 - fy) + (K[r1] * (1 - fx) + K[r1 + 1] * fx) * fy; b = S0 - Math.max(0.1, D0 * k + (corr.get(mi) || 0)); } }
      if (!(b < wl)) continue;
      const k = Math.min(800, Math.floor((wl - b) * 10)) * 3, j = i * 4;
      const bl = dno[i - 1], br = dno[i + 1], bu = dno[i - W], bd = dno[i + W];
      const sl = (bl === bl && br === br && bu === bu && bd === bd) ? Math.hypot(br - bl, bd - bu) * inv2pm : 0, sh = 1 - Math.min(0.32, sl * 0.45);
      a[j] = LUT[k] * sh; a[j + 1] = LUT[k + 1] * sh; a[j + 2] = LUT[k + 2] * sh; a[j + 3] = 240;
    }
    g.putImageData(im, 0, 0);
    const url = URL.createObjectURL(await new Promise(r => c.toBlob(r, 'image/png')));
    if (p.img) { const old = p.img._url; p.img.setUrl(url); setTimeout(() => URL.revokeObjectURL(old), 3000); }
    else { p.img = L.imageOverlay(url, p.LL, { pane: 'depth', interactive: false }); p.img.on('load', () => { const el = p.img.getElement(); if (el) el.style.zIndex = 2; }); }
  }
  recolor() { this.bandLayer?.setStyle(f => this.bandStyle(f)); return this.render(); }
  // ---- уточнення карти за замірами ехолота ----
  // Кожен замір порівнюється з картою «при повному рівні». Відношення «факт / карта» поширюється на всю ділянку:
  // на Дністрі плавно в радіусі ~2,5 км (далі вплив згасає), на малих водоймах — на всю водойму.
  // У самій точці (до 150 м) карта підганяється точно під замір. Що більше замірів — то сміливіше уточнення.
  fullSurf(lat, lon) { const [x, y] = this.toPx(lat, lon); return Math.max(this.levelCfg.npu, this.wn[Math.floor(y) * this.W + Math.floor(x)] || 0); }
  fullDepth(lat, lon) {
    if (this.kind === 'raster') { const b = this.bottomAt(lat, lon); return Number.isFinite(b) && this.LL.contains([lat, lon]) ? this.fullSurf(lat, lon) - b : NaN; }
    const d = this.modelDepth(lat, lon); return Number.isFinite(d) ? d + (S.drops[this._w] || 0) : NaN;
  }
  kAt(lat, lon, w) {
    if (this.kind !== 'raster') return (this.cKw && this.cKw[w ?? this._w]) || 1;
    const K = this.cK; if (!K) return 1;
    const [px, py] = this.toPx(lat, lon), gx = Math.max(0, px / this.cStep), gy = Math.max(0, py / this.cStep), x0 = Math.min(this.cGW - 2, gx | 0), y0 = Math.min(this.cGH - 2, gy | 0), fx = Math.min(1, gx - x0), fy = Math.min(1, gy - y0), r0 = y0 * this.cGW + x0, r1 = r0 + this.cGW;
    return (K[r0] * (1 - fx) + K[r0 + 1] * fx) * (1 - fy) + (K[r1] * (1 - fx) + K[r1 + 1] * fx) * fy;
  }
  // уточнена глибина при повному рівні
  corrD0(lat, lon, D0, w) {
    if (!(D0 > 0) || !this.cN) return D0;
    let d = D0 * this.kAt(lat, lon, w);
    if (this.kind === 'raster') { const [x, y] = this.toPx(lat, lon); d += this.corr.get(Math.floor(y) * this.W + Math.floor(x)) || 0; }
    else { let sw = 0, sv = 0, f = 0; for (const o of this.cLoc) { if (o.w !== w) continue; const r = map.distance([lat, lon], [o.lat, o.lon]); if (r > 150) continue; const ww = 1 / Math.max(r, 5) ** 2; sw += ww; sv += ww * o.res; f = Math.max(f, 1 - r / 150); } if (sw) d += sv / sw * f; }
    return Math.max(0.1, d);
  }
  buildCorrection(meas) {
    this.cK = null; this.cKw = {}; this.cLoc = []; this.corr = new Map(); this.cN = 0; this.cVer = (this.cVer || 0) + 1;
    const own = [];
    for (const m of meas) {
      if (!this.LL.contains([m.lat, m.lon])) continue;
      const D0m = this.fullDepth(m.lat, m.lon); if (!(D0m > 0.3)) continue;
      const w = this._w;
      let D0t;
      if (this.kind === 'raster') { if (!Number.isFinite(m.level)) continue; D0t = this.fullSurf(m.lat, m.lon) - (m.level - m.depth); }
      else D0t = m.depth + (Number.isFinite(m.drop) ? m.drop : 0);
      if (!(D0t >= 0)) continue;
      own.push({ lat: m.lat, lon: m.lon, w, D0m, D0t, lr: Math.log(Math.min(3, Math.max(1 / 3, Math.max(D0t, 0.2) / D0m))), wt: Math.min(1, D0m / 2) * (m.bulk ? 0.3 : 1) });
    }
    this.cN = own.length; if (!own.length) return;
    if (this.kind === 'raster') {
      const st = this.cStep = 8, gw = this.cGW = Math.floor((this.W - 1) / st) + 2, gh = this.cGH = Math.floor((this.H - 1) / st) + 2;
      const pm = (this.bounds.e - this.bounds.w) / this.W * 111320 * Math.cos((this.bounds.s + this.bounds.n) / 2 * Math.PI / 180);
      const RR = 2500, cell = pm * st, rc = Math.ceil(3 * RR / cell), num = new Float32Array(gw * gh), den = new Float32Array(gw * gh);
      for (const o of own) {
        const [px, py] = this.toPx(o.lat, o.lon), gx = px / st, gy = py / st;
        for (let y = Math.max(0, Math.floor(gy - rc)); y <= Math.min(gh - 1, Math.ceil(gy + rc)); y++) for (let x = Math.max(0, Math.floor(gx - rc)); x <= Math.min(gw - 1, Math.ceil(gx + rc)); x++) {
          const r = Math.hypot(x - gx, y - gy) * cell; if (r > 3 * RR) continue;
          const gg = Math.exp(-((r / RR) ** 2)) * o.wt, i = y * gw + x; num[i] += gg * o.lr; den[i] += gg;
        }
      }
      this.cK = new Float32Array(gw * gh); for (let i = 0; i < gw * gh; i++) this.cK[i] = Math.exp(num[i] / (den[i] + 0.5));
      // точна підгонка в околі заміру (150 м)
      const R = 150, rp = Math.ceil(R / pm), acc = new Map();
      for (const o of own) {
        const res = o.D0t - o.D0m * this.kAt(o.lat, o.lon), [cx, cy] = this.toPx(o.lat, o.lon);
        for (let y = Math.floor(cy - rp); y <= cy + rp; y++) for (let x = Math.floor(cx - rp); x <= cx + rp; x++) {
          if (x < 0 || y < 0 || x >= this.W || y >= this.H) continue;
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) * pm; if (d > R) continue;
          const i = y * this.W + x, w = 1 / Math.max(d, 5) ** 2, fade = 1 - d / R;
          const e = acc.get(i) || [0, 0, 0]; e[0] += w * res; e[1] += w; e[2] = Math.max(e[2], fade); acc.set(i, e);
        }
      }
      for (const [i, [sw, w, f]] of acc) this.corr.set(i, sw / w * f);
    } else {
      const by = {};
      for (const o of own) { const e = by[o.w] || (by[o.w] = [0, 0]); e[0] += o.wt * o.lr; e[1] += o.wt; }
      for (const [w, [n, d]] of Object.entries(by)) this.cKw[w] = Math.exp(n / (d + 0.5));
      this.cLoc = own.map(o => ({ ...o, res: o.D0t - o.D0m * (this.cKw[o.w] || 1) }));
    }
  }
  detAt(lat, lon) {
    for (const p of this.det || []) {
      if (!p.LL.contains([lat, lon])) continue;
      let x = (lon - p.bounds.w) / (p.bounds.e - p.bounds.w) * p.W - 0.5, y = (p.mN - merc(lat)) / (p.mN - p.mS) * p.H - 0.5;
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0; let s = 0, w = 0;
      for (const [dx, dy, k] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
        const xx = x0 + dx, yy = y0 + dy; if (xx < 0 || yy < 0 || xx >= p.W || yy >= p.H) continue;
        const v = p.dno[yy * p.W + xx]; if (v === v) { s += v * k; w += k; }
      }
      if (w > 0.25) return s / w;
    }
    return NaN;
  }
  depthAt(lat, lon) {
    if (this.kind === 'raster') {
      const bd = this.detAt(lat, lon), b = bd === bd && this.LL.contains([lat, lon]) ? bd : this.bottomAt(lat, lon); if (!Number.isFinite(b) || !this.LL.contains([lat, lon])) return NaN;
      const [x, y] = this.toPx(lat, lon), wn = this.wn[Math.floor(y) * this.W + Math.floor(x)] || 0, S0 = Math.max(this.levelCfg.npu, wn), D0 = S0 - b;
      return Math.max(this.level, wn) - (S0 - this.corrD0(lat, lon, D0));
    }
    const d = this.modelDepth(lat, lon); if (!Number.isFinite(d)) return NaN;
    const w = this._w, drop = S.drops[w] || 0; return this.corrD0(lat, lon, d + drop, w) - drop;
  }
  setVisible(on) {
    const lys = [this.relief, this.depthImg, this.bandLayer, ...(this.det || []).map(p => p.img)].filter(Boolean);
    for (const l of lys) { if (on && S.show.depth || (on && l === this.relief)) l.addTo(map); else map.removeLayer(l); }
    const z = map.getZoom();
    for (const [k, l, zmin] of [['rus', this.relL.rus, 11], ['brov', this.relL.brov, 13], ['brov', this.relL.sch, 14], ['pits', this.relL.pits, 13]]) {
      const want = on && S.show[k] && z >= zmin; if (want && !map.hasLayer(l)) l.addTo(map); if (!want && map.hasLayer(l)) map.removeLayer(l);
    }
    for (const [l, zmin] of [[this.isoL?.[0], 12], [this.isoL?.[1], 14], [this.isoL?.[2], 15], [this.isoD, 14]]) { if (!l) continue; const want = on && S.show.depth && S.show.iso && z >= zmin; if (want && !map.hasLayer(l)) l.addTo(map); if (!want && map.hasLayer(l)) map.removeLayer(l); }
  }
}
function bbox(g) { let a = [180, 90, -180, -90]; const walk = c => typeof c[0] === 'number' ? (a = [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[2], c[0]), Math.max(a[3], c[1])]) : c.forEach(walk); walk(g.coordinates); return a; }
function inRing(r, x, y) { let o = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) o = !o; } return o; }
function inPoly(p, x, y) { if (!inRing(p[0], x, y)) return false; for (let k = 1; k < p.length; k++) if (inRing(p[k], x, y)) return false; return true; }

const areaAt = (lat, lon) => AREAS.find(a => S.show.areas[a.id] !== false && Number.isFinite(a.modelDepth(lat, lon)));
function depthAt(lat, lon) { const a = areaAt(lat, lon); return a ? { d: a.depthAt(lat, lon), a, lat, lon } : null; }
// окремі водойми: Дністровське водосховище + водойми Бугу
function WATERS() {
  const out = [];
  for (const a of AREAS) {
    if (a.kind === 'raster') out.push({ id: 'dn', n: a.name, a, ha: 13000, c: [a.LL.getCenter().lat, a.LL.getCenter().lng], max: a.levelCfg.npu - a.levelCfg.min, dn: true });
    else for (const w of a.waters || []) out.push({ ...w, a });
  }
  return out;
}
function waterAt(lat, lon) {
  const r = depthAt(lat, lon); if (!r || !Number.isFinite(r.d)) return null;
  if (r.a.kind === 'raster') return WATERS().find(w => w.id === 'dn');
  r.a.modelDepth(lat, lon); return WATERS().find(w => w.id === r.a._w) || null;
}
// водойма та пониження рівня в момент заміру (для малих водойм рівень задається пониженням)
function waterMeta(lat, lon) { const w = waterAt(lat, lon); return w ? { water: w.id, drop: w.dn ? null : (S.drops[w.id] || 0) } : {}; }
function dropOf(w) { return w.dn ? w.a.levelCfg.npu - w.a.level : (S.drops[w.id] || 0); }
// водойма, яку зараз видно на карті (центр екрана): спершу та, що під центром, далі — найближча за межами
function viewWater() {
  const c = map.getCenter(), hit = waterAt(c.lat, c.lng); if (hit) return hit;
  const dist = w => { const b = w.dn ? [w.a.bounds.w, w.a.bounds.s, w.a.bounds.e, w.a.bounds.n] : w.bb; if (!b) return map.distance(c, w.c); const la = Math.max(b[1], Math.min(b[3], c.lat)), lo = Math.max(b[0], Math.min(b[2], c.lng)); return map.distance(c, [la, lo]) + (w.dn ? 0 : 1); };
  let best = null, bd = 1e12; for (const w of WATERS()) { if (!w.dn && w.ha < 1) continue; const d = dist(w); if (d < bd) { bd = d; best = w; } } return best;
}
function curWater() { const p = lastPos || map.getCenter(); return waterAt(p.lat, p.lng) || WATERS().map(w => ({ w, d: map.distance(p, w.c) })).sort((a, b) => a.d - b.d)[0]?.w; }
function waterPicker(sel, onPick) {
  const list = WATERS().filter(w => w.dn || w.ha >= 10 || !/^водойма \(/.test(w.n)).sort((a, b) => (b.dn ? 1e9 : b.ha) - (a.dn ? 1e9 : a.ha));
  return { html: `<label class="f">Водойма<select id="wPick">${list.map(w => `<option value="${w.id}" ${sel && sel.id === w.id ? 'selected' : ''}>${esc(w.n)}${w.dn ? '' : ' · ' + fmt(w.ha, 0) + ' га'}</option>`).join('')}</select></label>`, bind: () => { $('#wPick').onchange = e => { const w = WATERS().find(x => x.id === e.target.value); flyToWater(w); onPick(w); }; } };
}
function flyToWater(w) {
  if (!w) return; setFollow(false);
  const b = w.bb ? L.latLngBounds([w.bb[1], w.bb[0]], [w.bb[3], w.bb[2]]) : w.a.LL;
  map.fitBounds(b, { maxZoom: 15, paddingBottomRight: [0, Math.round(innerHeight * 0.45)] });
  toast(w.n);
}
// оцінка похибки розрахункової глибини у відсотках (див. «Про карту»)
function errPct(a, d, lat, lon) { if (a.kind !== 'raster') return 50; if (lat !== undefined && a.detAt) { const b = a.detAt(lat, lon); if (b === b) return Math.max(4, Math.round(120 / Math.max(d, 1))); } return d < 5 ? 40 : d < 10 ? 30 : d < 20 ? 20 : d < 35 ? 15 : 10; }
const dTxt = r => (r.d < 0.3 ? 'мілко' : '≈ ' + fmt(r.d) + ' м') + (r.d >= 0.3 ? ' ±' + errPct(r.a, r.d, r.lat, r.lon) + '%' : '');
function refreshAreas() { for (const a of AREAS) a.setVisible(S.show.areas[a.id] !== false && S.water !== false); drawLegend(); updateHere(); drawNums(); drawIsoLabels(); }
map.on('zoomend', () => { refreshAreas(); for (const a of AREAS) { a.iso?.setStyle(f => a.isoStyle(f)); a.isoD?.setStyle(f => a.isoStyle(f, true)); } });

function legendArea() { const c = map.getCenter(); return AREAS.find(a => a.LL.contains(c)) || AREAS[0]; }
function drawLegend() {
  const a = legendArea(), el = $('#legend');
  el.classList.toggle('hide', !S.show.depth || !a || !S.show.legend);
  if (!a) return;
  const p = PAL[S.pal] || PAL.chart;
  if (p.smooth) { const mx = a.kind === 'raster' ? 45 : 8, st = mx > 10 ? [0, 3, 6, 10, 15, 20, 25, 30, 35, 40, 45] : [0, 1, 2, 3, 4, 5, 6, 7, 8]; el.innerHTML = st.map(b => `<div><i style="background:${rgbHex(smoothCol(p, b))}"></i>${fmt(b, 0)}</div>`).join('') + '<div class="lu">м</div>'; return; }
  const cols = bandColors(a.bands);
  el.innerHTML = a.bands.map((b, i) => `<div><i style="background:${cols[i]}"></i>${fmt(b, b % 1 ? 1 : 0)}${i === a.bands.length - 1 ? '+' : ''}</div>`).join('') + '<div class="lu">м</div>';
}
map.on('moveend', drawLegend);
function updWarn() { const c = map.getCenter(), a = AREAS.find(x => x.det?.some(p => p.LL.contains(c))), det = a && a.detAt(c.lat, c.lng) === a.detAt(c.lat, c.lng); $('#warn').textContent = det ? 'Тут глибини з детальної карти: похибка близько ±1 м' : 'Глибини розрахункові: похибка ±10% на глибині, до ±40% на мілині'; }
map.on('moveend', () => { try { updWarn(); } catch {} });
$('#legend').onclick = () => { S.show.legend = false; saveS(); drawLegend(); toast('Шкалу сховано. Увімкнути: «Карти → Шкала глибин»'); };

/* ---------- підписи глибин на ізобатах (як на картах глибин) ---------- */
map.createPane('isolbl', map.getPane('norotatePane')).style.zIndex = 610; map.getPane('isolbl').style.pointerEvents = 'none';
const isoLblLayer = L.layerGroup().addTo(map);
function drawIsoLabels() { clearTimeout(drawIsoLabels.t); drawIsoLabels.t = setTimeout(drawIsoLabelsNow, 150); }
function drawIsoLabelsNow() {
  isoLblLayer.clearLayers();
  const z = map.getZoom(); if (!S.show.depth || !S.show.iso || S.water === false || z < 14) return;
  const vb = map.getBounds().pad(0.15), used = new Set(), cell = 64, gap = z >= 16 ? 230 : 300; let n = 0;
  const put = (coords, d) => {
    if (n > 180 || !(d > 0.3)) return;
    const t = Math.abs(d - Math.round(d)) < 0.05 ? String(Math.round(d)) : fmt(d, 1);
    let since = gap * 0.45, prev = null;
    for (const c of coords) {
      const p = map.project([c[1], c[0]], z);
      if (prev) {
        const dx = p.x - prev.x, dy = p.y - prev.y, L0 = Math.hypot(dx, dy); let along = 0;
        while (since + (L0 - along) >= gap && L0 > 0) {
          along += gap - since; since = 0;
          const q = L.point(prev.x + dx * along / L0, prev.y + dy * along / L0), ll = map.unproject(q, z);
          if (!vb.contains(ll)) continue;
          const key = Math.floor(q.x / cell) + ',' + Math.floor(q.y / cell); if (used.has(key)) continue; used.add(key);
          let ang = Math.atan2(dy, dx) * 180 / Math.PI + (map.getBearing ? map.getBearing() : 0); ang = ((ang + 540) % 360) - 180; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
          L.marker(ll, { pane: 'isolbl', interactive: false, keyboard: false, icon: L.divIcon({ className: 'isol', iconSize: [0, 0], html: `<span style="transform:translate(-50%,-50%) rotate(${ang.toFixed(0)}deg)">${t}</span>` }) }).addTo(isoLblLayer);
          if (++n > 180) return;
        }
        since += L0 - along;
      }
      prev = p;
    }
  };
  const inView = f => { const b = f._bb || (f._bb = bbox(f.geometry)); return !(b[2] < vb.getWest() || b[0] > vb.getEast() || b[3] < vb.getSouth() || b[1] > vb.getNorth()); };
  for (const a of AREAS) {
    if (S.show.areas[a.id] === false || !a.LL.intersects(vb)) continue;
    if (a.kind === 'raster') {
      for (const [ly, det] of [[a.isoD, true], ...(a.isoL || []).map(l => [l, false])]) {
        if (!ly || !map.hasLayer(ly)) continue;
        ly.eachLayer(l => { const f = l.feature; if (!inView(f)) return; const st = a.isoStyle(f, det); if (!st.opacity) return; const d = a.level - f.properties.e; if (z < 16 && Math.abs(d - Math.round(d)) > 0.05) return; put(f.geometry.coordinates, d); });
      }
    } else {
      for (const zn of a.zones) {
        if (zn.d <= 0 || zn.bb[2] < vb.getWest() || zn.bb[0] > vb.getEast() || zn.bb[3] < vb.getSouth() || zn.bb[1] > vb.getNorth()) continue;
        const k = (a.cKw && a.cKw[zn.w]) || 1, d = zn.d * k - (S.drops[zn.w] || 0);
        for (const p of zn.polys) put(p[0], d);
      }
    }
  }
}
map.on('moveend', drawIsoLabels);
// растрові шари (глибини, детальні ділянки, рельєф) після повороту/зсуву ставимо на місце заново
function resetOverlays() { for (const a of AREAS) for (const l of [a.relief, a.depthImg, ...(a.det || []).map(p => p.img)]) if (l && l._map) l._reset(); }
map.on('rotate', () => { resetOverlays(); drawIsoLabels(); });
map.on('moveend zoomend viewreset', resetOverlays);

/* ---------- цифри глибин прямо на воді ---------- */
const numLayer = L.layerGroup().addTo(map);
function drawNums() {
  numLayer.clearLayers();
  if (!S.show.depth || !S.show.dnums || S.water === false || map.getZoom() < 12) return;
  if (S.show.iso && map.getZoom() >= 14) return;              // ближче — підписи на ізобатах
  const sz = map.getSize(), step = map.getZoom() >= 16 ? 64 : 76, used = [];
  for (let y = step / 2; y < sz.y; y += step) for (let x = step / 2 + ((y / step) % 2 ? step / 2 : 0); x < sz.x; x += step) {
    const ll = map.containerPointToLatLng([x, y]), r = depthAt(ll.lat, ll.lng);
    if (!r || !Number.isFinite(r.d) || r.d < 0.3) continue;
    const t = r.d < 10 ? fmt(r.d) : fmt(r.d, 0);
    L.marker(ll, { pane: 'labels', interactive: false, keyboard: false, icon: L.divIcon({ className: 'dn', html: t, iconSize: null }) }).addTo(numLayer);
  }
}
map.on('moveend zoomend', drawNums);

/* ---------- дороги ---------- */
const ROAD = { 1: ['#c92a2a', 4, 8], 2: ['#e8590c', 3.2, 8], 3: ['#f59f00', 2.6, 9], 4: ['#fab005', 2, 10], 5: ['#868e96', 1.4, 12], 6: ['#a08c6e', 1, 14] };
let roadsLayer = null, roadsData = [];
function decode(a) { const out = []; let y = 0, x = 0; for (let i = 0; i < a.length; i += 2) { y += a[i]; x += a[i + 1]; out.push([y / 1e5, x / 1e5]); } return out; }
async function loadRoads() {
  try { roadsData = (await getJSON('data/roads.json')).map(([c, ref, name, g]) => ({ c, ref, name, ll: decode(g) })); } catch { roadsData = []; }
  roadsLayer = L.layerGroup();
  for (const r of roadsData) {
    const [col, w] = ROAD[r.c] || ROAD[5];
    r.casing = r.c <= 4 ? L.polyline(r.ll, { renderer: roadRenderer, color: '#fff', weight: w + 2, opacity: 0.9, interactive: false }) : null;
    r.line = L.polyline(r.ll, { renderer: roadRenderer, color: col, weight: w, opacity: 0.95, interactive: false });
  }
  syncRoads();
}
function syncRoads() {
  if (!roadsLayer) return;
  const z = map.getZoom(); roadsLayer.clearLayers();
  if (S.show.roads) {
    for (const r of roadsData) if (r.casing && z >= ROAD[r.c][2]) roadsLayer.addLayer(r.casing);
    for (const r of roadsData) if (z >= ROAD[r.c][2]) roadsLayer.addLayer(r.line);
  }
  if (!map.hasLayer(roadsLayer)) roadsLayer.addTo(map);
}
map.on('zoomend', syncRoads);

/* ---------- назви ---------- */
const PC = {
  city: { z: 8, cls: 'pl c' }, town: { z: 9, cls: 'pl t' }, village: { z: 11, cls: 'pl v' }, suburb: { z: 12, cls: 'pl v' },
  hamlet: { z: 13, cls: 'pl h' }, locality: { z: 14, cls: 'pl h' }, island: { z: 13, cls: 'pl h' },
  res: { z: 10, cls: 'pw big' }, water: { z: 11, cls: 'pw' }, bay: { z: 11, cls: 'pw' }, river: { z: 11, cls: 'pw' },
  beach: { z: 14, cls: 'po', ico: 'Пляж' }, dam: { z: 12, cls: 'po', ico: 'Гребля' }, weir: { z: 13, cls: 'po', ico: 'Поріг' },
  slipway: { z: 13, cls: 'po', ico: 'Спуск човнів' }, marina: { z: 13, cls: 'po', ico: 'Причал' }, pier: { z: 14, cls: 'po', ico: 'Пірс' },
  camp: { z: 14, cls: 'po', ico: 'Кемпінг' }, view: { z: 14, cls: 'po', ico: 'Оглядовий' }, hist: { z: 14, cls: 'po', ico: '' },
  spring: { z: 15, cls: 'po', ico: 'Джерело' }, cape: { z: 14, cls: 'po', ico: 'Мис' }, rock: { z: 15, cls: 'po', ico: 'Скеля' },
  fishing: { z: 13, cls: 'po', ico: 'Рибалка' }, hotel: { z: 15, cls: 'po', ico: 'Ночівля' }, attraction: { z: 14, cls: 'po', ico: '' }, bridge: { z: 15, cls: 'po', ico: 'Міст' },
};
let PLACES = [];
const labelLayer = L.layerGroup().addTo(map);
async function loadPlaces() { try { PLACES = (await getJSON('data/places.json')).map(([lat, lon, k, name, imp]) => ({ lat, lon, k, name, imp: imp || 0 })); } catch { PLACES = []; } syncLabels(); }
function syncLabels() {
  labelLayer.clearLayers();
  const z = map.getZoom(), b = map.getBounds().pad(0.2);
  for (const p of PLACES) {
    const c = PC[p.k]; if (!c || z < c.z - (p.imp ? 1 : 0) + (p.name ? 0 : 2) || !b.contains([p.lat, p.lon])) continue;
    const isPlace = c.cls.startsWith('pl'); if (isPlace ? !S.show.places : !S.show.poi) continue;
    const txt = c.ico !== undefined ? (c.ico && p.name ? `${c.ico}: ${p.name}` : (p.name || c.ico)) : p.name; if (!txt) continue;
    L.marker([p.lat, p.lon], { pane: 'labels', interactive: false, keyboard: false, icon: L.divIcon({ className: 'lbl ' + c.cls, html: `<span>${esc(txt)}</span>`, iconSize: null }) }).addTo(labelLayer);
  }
}
map.on('moveend', syncLabels);

/* ---------- GPS ---------- */
let gpsWatch = null, me = null, meAcc = null, follow = false, lastPos = null, lastAcc = 0, firstFix = true;
function updateHere() {
  if (!lastPos) return;
  const r = depthAt(lastPos.lat, lastPos.lng);
  $('#hereLbl').textContent = 'Глибина під вами';
  if (r && Number.isFinite(r.d)) { $('#hereDepth').textContent = r.d < 0 ? 'суша' : r.d < 0.3 ? 'мілко' : '≈ ' + fmt(r.d) + ' м'; const ww = waterAt(lastPos.lat, lastPos.lng), dr = ww ? dropOf(ww) : 0; $('#hereSub').textContent = (r.d >= 0.3 ? '±' + errPct(r.a, r.d, r.lat, r.lon) + '% · ' : '') + (dr >= 0.25 ? 'вода −' + fmt(dr) + ' м від повної' : r.a.short); }
  else { $('#hereDepth').textContent = 'поза водою'; $('#hereSub').textContent = 'точність GPS ' + Math.round(lastAcc) + ' м'; }
}
function setFollow(on) { follow = on; $('#bGps').setAttribute('aria-pressed', String(on)); }
function startGps(center) {
  if (!('geolocation' in navigator)) { $('#hereSub').textContent = 'немає GPS'; return; }
  if (gpsWatch !== null) { if (lastPos) { setFollow(true); map.setView(lastPos, Math.max(map.getZoom(), 15)); } return; }
  if (center) setFollow(true);
  gpsWatch = navigator.geolocation.watchPosition(pos => {
    const ll = L.latLng(pos.coords.latitude, pos.coords.longitude); lastPos = ll; lastAcc = pos.coords.accuracy; lastCourse = (pos.coords.speed > 0.6 && Number.isFinite(pos.coords.heading)) ? pos.coords.heading : NaN;
    if (!me) { meAcc = L.circle(ll, { radius: lastAcc, color: '#d6127e', weight: 1, fillOpacity: 0.08, interactive: false }).addTo(map); me = L.circleMarker(ll, { radius: 9, color: '#fff', weight: 3, fillColor: '#d6127e', fillOpacity: 1, interactive: false }).addTo(map); }
    else { me.setLatLng(ll); meAcc.setLatLng(ll).setRadius(lastAcc); }
    if (firstFix) { firstFix = false; if (AREAS.some(a => a.LL.pad(0.05).contains(ll)) || follow) { setFollow(true); map.setView(ll, Math.max(map.getZoom(), 14)); } }
    else if (follow) map.panTo(ll, { animate: true, duration: 0.5 });
    updateHere(); if (NAV) updateNav();
  }, err => {
    gpsWatch = null; setFollow(false); $('#hereDepth').textContent = '—';
    $('#hereSub').textContent = err.code === 1 ? 'GPS вимкнено' : 'немає сигналу GPS';
    if (err.code === 1) toast('Щоб бачити себе на карті: Параметри → Конфіденційність → Служби геолокації → увімкнути', 6000);
  }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 60000 });
}
map.on('dragstart', () => { if (follow) setFollow(false); });
$('#here').onclick = () => openLevel();
$('#bGps').onclick = () => { if (gpsWatch === null) return startGps(true); if (!lastPos) return toast('Шукаю супутники GPS…'); setFollow(true); map.setView(lastPos, Math.max(map.getZoom(), 15)); };

/* ---------- панелі ---------- */
function sheet(html) { const s = $('#sheet'); s.innerHTML = html; s.classList.add('open'); s.scrollTop = 0; s.querySelector('[data-x]')?.addEventListener('click', closeSheet); }
function closeSheet() { $('#sheet').classList.remove('open'); }
function dialog(html, onSubmit) {
  const f = $('#dlgForm'); f.innerHTML = html; $('#dlg').classList.remove('hide');
  const close = () => { $('#dlg').classList.add('hide'); f.innerHTML = ''; };
  f.onsubmit = async e => { e.preventDefault(); if (await onSubmit(new FormData(f)) !== false) close(); };
  f.querySelector('[data-close]')?.addEventListener('click', close);
  return f;
}
function askConfirm(text, yes = 'Так', danger = true) {
  return new Promise(res => {
    const f = dialog(`<h2>${esc(text)}</h2><div class="row"><button class="btn ${danger ? 'm' : 'p'}" type="submit">${esc(yes)}</button><button class="btn" type="button" data-close>Скасувати</button></div>`, () => { res(true); });
    f.querySelector('[data-close]').addEventListener('click', () => res(false));
  });
}
function askText(title, ph) {
  return new Promise(res => {
    const f = dialog(`<h2>${esc(title)}</h2><label class="f"><input name="v" type="text" maxlength="30" placeholder="${esc(ph || '')}"></label><div class="row"><button class="btn p" type="submit">Готово</button><button class="btn" type="button" data-close>Пропустити</button></div>`, fd => { res(String(fd.get('v') || '').trim()); });
    f.querySelector('[data-close]').addEventListener('click', () => res(''));
  });
}
let pickCb = null;
function pick(text, cb) { pickCb = cb; $('#modeText').textContent = text; $('#mode').classList.remove('hide'); closeSheet(); }
$('#modeCancel').onclick = () => { pickCb = null; $('#mode').classList.add('hide'); };
map.on('click', e => {
  if (RUL) { RUL.push(rulerSnap(e.latlng)); map.closePopup(); drawRuler(); return; }
  if (pickCb) { const cb = pickCb; pickCb = null; $('#mode').classList.add('hide'); cb(e.latlng); return; }
  if ($('#sheet').classList.contains('open')) { closeSheet(); return; }
  const r = depthAt(e.latlng.lat, e.latlng.lng); if (!r || !Number.isFinite(r.d)) return;
  const div = document.createElement('div'); div.className = 'dpop';
  div.innerHTML = `${r.d < 0 ? '<b>Оголилось</b> при цьому рівні води' : r.d < 0.3 ? '<b>Мілко</b>' : 'Глибина <b>≈ ' + fmt(r.d) + ' м</b> <span class="note">±' + errPct(r.a, r.d, r.lat, r.lon) + '%</span>'}<br><span class="note">${esc(r.a.short)} · розрахункова</span><br>`;
  const row = document.createElement('div'); row.className = 'row';
  const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = 'Мітка тут'; b.onclick = () => { map.closePopup(); newMark(e.latlng); };
  const g = document.createElement('button'); g.className = 'btn sm p'; g.textContent = 'Маршрут сюди'; g.onclick = () => { map.closePopup(); navTo(e.latlng, 'Точка на карті'); };
  row.append(g, b); div.appendChild(row); L.DomEvent.disableClickPropagation(div);
  L.popup({ closeButton: false }).setLatLng(e.latlng).setContent(div).openOn(map);
});

/* ---------- мітки ---------- */
let PTS = [];
let SHARED = [];
const markLayer = L.layerGroup().addTo(map);
function pinIcon(p, shared) {
  const t = MT[p.type] || MT.fish;
  if (p.type === 'depth') return L.divIcon({ className: '', iconSize: null, iconAnchor: [0, 0], html: `<div class="dmark">${fmt(p.depth)}</div>` });
  const glyph = { fish: '<path d="M7 12c2-3 6-4 9-2l2-2v8l-2-2c-3 2-7 1-9-2z" fill="#fff"/>', spot: '<circle cx="12" cy="10" r="3.2" fill="none" stroke="#fff" stroke-width="1.8"/><circle cx="12" cy="10" r="1" fill="#fff"/>', snag: '<path d="M9 7l6 6M15 7l-6 6" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
    pit: '<path d="M7.5 8.5c1.5 4 7.5 4 9 0" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="11" r="1.2" fill="#fff"/>',
    edge: '<path d="M7 7.5h4v5h6" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>',
    stone: '<path d="M8 13l1.5-4 3-1.5 3 2 .5 3.5z" fill="#fff"/>',
    bush: '<path d="M12 14V9M12 11l-3-3M12 10l3-3M12 12l-4-1M12 12l4-1" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>' }[p.type] || '';
  return L.divIcon({ className: '', iconSize: [32, 32], iconAnchor: [16, 30], html: `<svg width="32" height="32" viewBox="0 0 24 24"><path d="M12 22.5s-7.5-6.4-7.5-12.4a7.5 7.5 0 0 1 15 0c0 6-7.5 12.4-7.5 12.4z" fill="${t.color}" stroke="${shared ? '#ffe066' : '#fff'}" stroke-width="${shared ? 2.2 : 1.4}"/>${glyph}</svg>` });
}
async function reloadMarks() {
  PTS = (await db.all().catch(() => [])).map(p => ({ type: p.type || (Number.isFinite(p.depth) ? 'depth' : 'fish'), ...p }));
  markLayer.clearLayers();
  for (const p of PTS) {
    if (!S.show.marks[p.type]) continue;
    if (p.bulk) { L.circleMarker([p.lat, p.lon], { renderer: ptRenderer, radius: 2.5, weight: 1, color: '#fff', fillColor: MT.depth.color, fillOpacity: 1, interactive: false }).addTo(markLayer); continue; }
    const m = L.marker([p.lat, p.lon], { icon: pinIcon(p), riseOnHover: true }).addTo(markLayer);
    m.on('click', () => markPopup(p, m));
  }
  const own = new Set(PTS.map(p => p.u));
  for (const p of SHARED) {
    if (own.has(p.u) || !MT[p.type] || !S.show.marks[p.type]) continue;
    if (p.bulk) { L.circleMarker([p.lat, p.lon], { renderer: ptRenderer, radius: 2.5, weight: 1, color: '#ffe066', fillColor: MT.depth.color, fillOpacity: 1, interactive: false }).addTo(markLayer); continue; }
    const m = L.marker([p.lat, p.lon], { icon: pinIcon(p, true), riseOnHover: true }).addTo(markLayer);
    m.on('click', () => markPopup(p, m, true));
  }
  const meas = S.useMeas === false ? [] : measList(), sig = meas.map(m => m.u + ':' + m.depth + ':' + m.lat).join('|');
  if (sig !== reloadMarks.sig || !reloadMarks.done) {
    reloadMarks.sig = sig; reloadMarks.done = true;
    for (const a of AREAS) { a.buildCorrection(meas); if (a.kind === 'raster') await a.render(); else a.bandLayer?.setStyle(f => a.bandStyle(f)); a.iso?.setStyle(f => a.isoStyle(f)); }
  }
  refreshAreas();
  if (S.fish?.keys?.length) try { runFish(); } catch {}
}
// заміри глибини (свої й спільні); густі записи ехолота проріджуємо до ~50 м
function measList() {
  const out = [], cell = new Map();
  for (const p of [...PTS, ...SHARED]) {
    if (p.type !== 'depth' || !Number.isFinite(p.depth) || p.deleted) continue;
    if (!p.bulk) { out.push(p); continue; }
    const k = Math.round(p.lat * 2000) + ':' + Math.round(p.lon * 1400), e = cell.get(k);
    if (!e) cell.set(k, { ...p, n: 1 }); else { e.depth = (e.depth * e.n + p.depth) / (e.n + 1); e.n++; }
  }
  return out.concat([...cell.values()]);
}
function markPopup(p, m, shared) {
  const t = MT[p.type], r = depthAt(p.lat, p.lon);
  const div = document.createElement('div'); div.className = 'dpop';
  div.innerHTML = `<span class="tag" style="background:${t.color}">${t.name}</span><br><b style="font-size:17px">${esc(p.note || '')}</b>
    ${Number.isFinite(p.depth) ? `<br>Ехолот: <b>${fmt(p.depth)} м</b>${p.level ? ` <span class="note">(рівень ${fmt(p.level)})</span>` : ''}` : ''}
    ${p.fish ? `<br>Риба: ${esc(p.fish)}` : ''}<br><span class="note">${new Date(p.t).toLocaleDateString('uk-UA')}${r && Number.isFinite(r.d) && p.type !== 'depth' ? ' · за картою ≈ ' + fmt(r.d) + ' м' : ''}${p.by ? ' · від: ' + esc(p.by) : ''}</span><br>`;
  const row = document.createElement('div'); row.className = 'row';
  const ed = document.createElement('button'); ed.className = 'btn sm'; ed.textContent = 'Змінити'; ed.onclick = () => { map.closePopup(); newMark(L.latLng(p.lat, p.lon), p); };
  const del = document.createElement('button'); del.className = 'btn sm d'; del.textContent = 'Видалити';
  del.onclick = async () => { map.closePopup(); if (!(await askConfirm('Видалити мітку «' + (p.note || MT[p.type].name) + '»?', 'Видалити'))) return; await delMarks([p]); toast('Мітку видалено'); };
  const go = document.createElement('button'); go.className = 'btn sm p'; go.textContent = 'Маршрут'; go.onclick = () => { map.closePopup(); navTo(L.latLng(p.lat, p.lon), p.note || MT[p.type].name); };
  if (shared) { del.onclick = async () => { map.closePopup(); if (!(await askConfirm('Прибрати мітку «' + (p.note || MT[p.type].name) + '»' + (REG.code ? ' з реєстру для всіх?' : ' з вашої карти?'), 'Видалити'))) return; await delShared(p); toast('Мітку видалено'); }; row.append(go, del); } else row.append(go, ed, del); div.appendChild(row); L.DomEvent.disableClickPropagation(div);
  L.popup().setLatLng(m.getLatLng()).setContent(div).openOn(map);
}
function newMark(ll, old) {
  const r = depthAt(ll.lat, ll.lng), area = r?.a;
  let type = old?.type || 'fish';
  const f = dialog(`<h2>${old ? 'Змінити мітку' : 'Нова мітка'}</h2>
    <div class="seg4" role="group">${Object.entries(MT).map(([k, t]) => `<button type="button" data-k="${k}" aria-pressed="${k === type}"><i style="background:${t.color}"></i>${t.name}</button>`).join('')}</div>
    <p class="note" id="mHint"></p>
    <label class="f" id="fDepth">Глибина з ехолота, м<input name="depth" type="number" step="0.1" min="0" inputmode="decimal" value="${old?.depth ?? ''}"></label>
    <label class="f" id="fFish">Яка риба<input name="fish" type="text" maxlength="60" placeholder="напр. судак, лящ" value="${esc(old?.fish || '')}"></label>
    <label class="f">Нотатка<input name="note" type="text" maxlength="140" placeholder="напр. бровка, яма, на джиг" value="${esc(old?.note || '')}"></label>
    <p class="note">${r && Number.isFinite(r.d) ? 'За картою тут ≈ ' + fmt(r.d) + ' м. ' : ''}${area?.level ? 'Рівень води зараз ' + fmt(area.level) + ' м.' : ''}</p>
    <div class="row"><button class="btn p" type="submit">Зберегти</button><button class="btn" type="button" data-close>Скасувати</button></div>`,
  async fd => {
    const dep = parseFloat(String(fd.get('depth') || '').replace(',', '.'));
    if (type === 'depth' && !Number.isFinite(dep)) { toast('Вкажіть глибину з ехолота'); return false; }
    const p = { ...(old || {}), type, lat: ll.lat, lon: ll.lng, t: old?.t || Date.now(), u: old?.u || uid(), note: String(fd.get('note') || '').trim(), fish: String(fd.get('fish') || '').trim(), depth: Number.isFinite(dep) ? dep : null, level: old?.level ?? area?.level ?? null, ...(old ? {} : waterMeta(ll.lat, ll.lng)) };
    p.mt = Date.now();
    if (old) await db.put(p); else { delete p.id; await db.add(p); }
    regSoon();
    await reloadMarks();
    if (type !== 'depth' || !area) { toast('Мітку збережено'); return; }
    if (S.useMeas === false) { toast('Замір збережено. Уточнення карти вимкнене в «Мітках».'); return; }
    const k = area.kAt(ll.lat, ll.lng, p.water), pc = Math.round((k - 1) * 100);
    toast(`Замір збережено. Карта показувала ≈ ${fmt(r?.d)} м, ехолот — ${fmt(dep)} м. ` + (Math.abs(pc) >= 1 ? `Глибини ${area.kind === 'raster' ? 'на кілька кілометрів довкола' : 'по всій водоймі'} уточнено: ${pc > 0 ? 'глибше' : 'мілкіше'} на ${Math.abs(pc)}%.` : 'Карту в цьому місці підігнано під замір.'), 7000);
  });
  const sync = () => { f.querySelectorAll('.seg4 button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === type))); $('#mHint').textContent = MT[type].hint; $('#fFish').classList.toggle('hide', type !== 'fish' && type !== 'spot'); $('#fDepth').querySelector('input').required = type === 'depth'; };
  f.querySelectorAll('.seg4 button').forEach(b => b.onclick = () => { type = b.dataset.k; sync(); });
  sync();
}
$('#bMark').onclick = () => {
  const list = PTS.filter(p => !p.bulk).sort((a, b) => b.t - a.t);
  const cnt = k => PTS.filter(p => p.type === k).length;
  sheet(`<div class="hd"><h2>Мітки</h2><button class="x" data-x aria-label="Закрити">×</button></div>
    <div class="row"><button class="btn m" id="mHere">Мітка там, де я</button><button class="btn" id="mMap">Вибрати на карті</button></div>
    <h3>Показувати</h3>
    <div class="chips">${Object.entries(MT).map(([k, t]) => `<label class="chip"><input type="checkbox" data-mt="${k}" ${S.show.marks[k] ? 'checked' : ''}><i style="background:${t.color}"></i>${t.name} <span class="note">${cnt(k)}</span></label>`).join('')}</div>
    <h3>Уточнення карти за ехолотом</h3>
    <label class="chip"><input type="checkbox" id="mUse" ${S.useMeas !== false ? 'checked' : ''}>Перераховувати глибини за замірами <span class="note">${measList().length}</span></label>
    <p class="note">Кожен замір «Глибина з ехолота» уточнює карту: у точці — точно, а довкола — пропорційно (на Дністрі в радіусі кількох км, на малих водоймах — уся водойма). Що більше замірів у різних місцях, то точніша карта. Ставте заміри і на глибокому, і на мілкому.</p>
    ${regHtml()}
    <h3>Обмін мітками</h3>
    <p class="note">Надішліть свої мітки другу (Telegram, Viber) або відкрийте файл, який надіслали вам. Однакові мітки не задвоюються.</p>
    <div class="row"><button class="btn" id="mShare">Поділитися мітками</button><label class="btn">Додати з файлу<input id="mImp" type="file" accept=".json,.csv,.txt,.gpx,application/json,text/csv" hidden></label></div>
    <p class="note">«Додати з файлу» приймає і записи ехолота у CSV/GPX (Deeper, Lowrance, Garmin): кожна точка стане заміром глибини.</p>
    ${list.length ? `<h3>Список</h3><div class="list">${list.slice(0, 200).map(p => `<div class="it"><i style="background:${MT[p.type].color}"></i><span>${esc(p.note || MT[p.type].name)}${Number.isFinite(p.depth) ? ' · ' + fmt(p.depth) + ' м' : ''}<br><span class="note">${new Date(p.t).toLocaleDateString('uk-UA')}${p.fish ? ' · ' + esc(p.fish) : ''}</span></span><button class="btn sm" data-go="${p.id}">Показати</button><button class="btn sm d" data-del="${p.id}" aria-label="Видалити">✕</button></div>`).join('')}</div>` : '<p class="note">Міток поки немає.</p>'}
    ${PTS.some(p => p.bulk) ? '<div class="row"><button class="btn d" id="mDelBulk">Видалити всі імпортовані заміри</button></div>' : ''}`);
  $('#sheet').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const p = PTS.find(x => x.id === +b.dataset.del); if (!p || !(await askConfirm('Видалити мітку «' + (p.note || MT[p.type].name) + '»?', 'Видалити'))) return; await delMarks([p]); $('#bMark').click(); toast('Мітку видалено'); });
  $('#mDelBulk')?.addEventListener('click', async () => { const ids = PTS.filter(p => p.bulk).map(p => p.id); if (!(await askConfirm('Видалити ' + ids.length + ' імпортованих замірів?', 'Видалити'))) return; await delMarks(PTS.filter(p => p.bulk)); closeSheet(); });
  $('#mHere').onclick = () => { if (!lastPos) { toast('Ще немає GPS-позиції. Натисніть «Я тут» і зачекайте.'); startGps(true); return; } closeSheet(); newMark(lastPos); };
  $('#mMap').onclick = () => pick('Торкніться місця для мітки', ll => newMark(ll));
  $('#sheet').querySelectorAll('[data-mt]').forEach(c => c.onchange = () => { S.show.marks[c.dataset.mt] = c.checked; saveS(); reloadMarks(); });
  $('#sheet').querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const p = PTS.find(x => x.id === +b.dataset.go); if (p) { closeSheet(); setFollow(false); map.setView([p.lat, p.lon], 16); } });
  $('#mShare').onclick = shareMarks;
  $('#rgSync')?.addEventListener('click', async () => { await regSync(true); $('#bMark').click(); });
  $('#rgCode')?.addEventListener('click', regEnterCode);
  $('#mUse').onchange = e => { S.useMeas = e.target.checked; saveS(); reloadMarks(); toast(S.useMeas ? 'Карту уточнено за замірами' : 'Показано вихідну карту без замірів'); };
  $('#mImp').onchange = e => importFile(e.target.files[0]);
};

/* ---------- спільний реєстр (Google Таблиця) ---------- */
// Адреса веб-застосунку Apps Script. Читати можуть усі, додавати — лише з кодом.
const REG = { url: '', k: '', code: '', by: '', sent: {}, tomb: [], since: 0, rows: {}, last: 0, err: '' };
const regSave = () => { const { url, k, ...rest } = REG; return db.set('reg', rest).catch(() => {}); };
async function regLoad() {
  try { Object.assign(REG, (await db.get('reg')) || {}); } catch {}
  try { const c = await getJSON('data/reg.json'); REG.url = c.url || ''; REG.k = c.k || ''; } catch { REG.url = ''; }
  // посилання-запрошення з кодом для запису: …/#p=<пароль>&c=<код>
  try { const c = await db.get('regcode'); if (c) { REG.code = c; await db.set('regcode', ''); regSave(); } } catch {}
  if (!REG.by) REG.by = (await db.get('myname').catch(() => '')) || '';
  SHARED = Object.values(REG.rows || {});
}
const regRow = p => ({ u: p.u, type: p.type, lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), depth: Number.isFinite(p.depth) ? p.depth : null, level: Number.isFinite(p.level) ? p.level : null, drop: Number.isFinite(p.drop) ? p.drop : null, water: p.water || '', fish: p.fish || '', note: p.note || '', by: p.by || REG.by || '', t: p.t, acc: p.acc, bulk: p.bulk ? 1 : '' });
async function delMarks(list) {
  await db.tx('pts', 'readwrite', st => list.forEach(p => st.delete(p.id)));
  for (const p of list) if (REG.sent[p.u]) { REG.tomb.push({ ...regRow(p), deleted: 1 }); delete REG.sent[p.u]; }
  regSave(); await reloadMarks(); regSoon();
}
async function delShared(p) {
  delete REG.rows[p.u]; SHARED = Object.values(REG.rows);
  if (REG.code) REG.tomb.push({ ...regRow(p), deleted: 1 }); else (REG.hidden ||= []).push(p.u);
  regSave(); await reloadMarks(); regSoon();
}
const regPending = () => PTS.filter(p => p.u && REG.sent[p.u] !== (p.mt || p.t));
let regBusy = false, regT = 0;
function regSoon(ms = 2500) { clearTimeout(regT); regT = setTimeout(() => regSync(), ms); }
async function regSync(loud) {
  if (!REG.url || regBusy || !navigator.onLine) { if (loud) toast(!REG.url ? 'Спільний реєстр ще не налаштовано' : 'Немає інтернету — заміри відправляться пізніше'); return; }
  regBusy = true; let sent = 0, got = 0;
  try {
    // 1) відправити свої нові/змінені мітки та видалення
    const pend = regPending();
    if (REG.code && (pend.length || REG.tomb.length)) {
      for (let i = 0; i < pend.length || (i === 0 && REG.tomb.length); i += 2000) {
        const part = pend.slice(i, i + 2000), body = { code: REG.code, k: REG.k, points: [...part.map(regRow), ...(i === 0 ? REG.tomb : [])] };
        const r = await (await fetch(REG.url, { method: 'POST', body: JSON.stringify(body) })).json();
        if (!r.ok) { REG.err = r.err === 'code' ? 'Невірний код — ваші мітки не відправляються' : 'Помилка таблиці'; if (r.err === 'code') REG.code = ''; break; }
        for (const p of part) REG.sent[p.u] = p.mt || p.t;
        if (i === 0) REG.tomb = [];
        sent += part.length; REG.err = '';
      }
    }
    // 2) забрати нове від інших
    const r = await (await fetch(REG.url + (REG.url.includes('?') ? '&' : '?') + 'since=' + (REG.since || 0) + '&k=' + REG.k)).json();
    if (r.ok) {
      const own = new Set(PTS.map(p => p.u));
      for (const x of r.rows) {
        REG.since = Math.max(REG.since || 0, +x.added || 0);
        if (own.has(x.u)) continue;
        if (x.deleted) { delete REG.rows[x.u]; continue; }
        const p = { ...x, lat: +x.lat, lon: +x.lon, t: +x.t, depth: x.depth === '' || x.depth === null ? null : +x.depth, level: x.level === '' || x.level === null ? null : +x.level, drop: x.drop === '' || x.drop === null || x.drop === undefined ? null : +x.drop, bulk: !!x.bulk, shared: 1 };
        if (Number.isFinite(p.lat) && Number.isFinite(p.lon) && MT[p.type]) { REG.rows[p.u] = p; got++; }
      }
      SHARED = Object.values(REG.rows).filter(x => !(REG.hidden || []).includes(x.u)); REG.last = Date.now();
    }
    regSave();
    if (got || sent) await reloadMarks();
    if (loud) toast(REG.err || `Реєстр оновлено: відправлено ${sent}, отримано нових ${got}`);
    else if (got) toast(`Отримано ${got} нових міток від інших рибалок`);
  } catch (e) { if (loud) toast('Не вдалося з’єднатися з реєстром, спробую пізніше'); }
  finally { regBusy = false; }
}
async function regEnterCode() {
  const c = await askText('Код для запису', 'код дає власник реєстру'); if (!c) return;
  try { const r = await (await fetch(REG.url + (REG.url.includes('?') ? '&' : '?') + 'check=' + encodeURIComponent(c) + '&k=' + REG.k)).json(); if (!r.code) { toast('Код невірний'); return; } } catch { toast('Немає зв’язку з реєстром, спробуйте пізніше'); return; }
  REG.code = c;
  if (!REG.by) { const n = await askText('Ваше ім\'я', 'щоб інші бачили, чиї це заміри'); if (n) { REG.by = n; db.set('myname', n); } }
  regSave(); toast('Готово! Ваші мітки тепер потрапляють у спільний реєстр'); regSync(true);
}
function regHtml() {
  if (!REG.url) return '';
  const pend = regPending().length + REG.tomb.length, n = SHARED.length;
  return `<h3>Спільний реєстр</h3>
    <p class="note">${REG.code ? `Ви додаєте мітки як <b>${esc(REG.by || 'без імені')}</b>. ${pend ? 'Чекають відправки: ' + pend + ' (відправляться, щойно буде інтернет).' : 'Усе відправлено.'}` : 'Ви бачите мітки інших. Щоб додавати свої — потрібен код.'} Від інших: ${n}${REG.last ? ', оновлено ' + new Date(REG.last).toLocaleString('uk-UA', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}.${REG.err ? '<br><b style="color:#c92a2a">' + esc(REG.err) + '</b>' : ''}</p>
    <div class="row"><button class="btn" id="rgSync">Оновити зараз</button>${REG.code ? '' : '<button class="btn m" id="rgCode">Ввести код</button>'}</div>`;
}
window.addEventListener('online', () => regSoon(1000));
setInterval(() => { if (document.visibilityState === 'visible') regSync(); }, 10 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - REG.last > 5 * 60 * 1000) regSoon(1500); });

/* ---------- обмін ---------- */
function saveFile(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: name }).catch(() => {}); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
async function shareMarks() {
  let by = await db.get('myname').catch(() => null);
  if (!by) { by = await askText('Ваше ім\'я', 'щоб друг бачив, чиї це мітки'); if (by) db.set('myname', by); }
  const pts = PTS.map(({ id, ...p }) => ({ ...p, by: p.by || by || '' }));
  saveFile('mitky-' + new Date().toLocaleDateString('uk-UA').replace(/\./g, '-') + '.json', JSON.stringify({ app: 'karta-glybyn', v: 3, points: pts }), 'application/json');
}
function parseCSV(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim()); if (!lines.length) return null;
  const delim = [';', '\t', ','].map(d => [d, lines[0].split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const num = s => parseFloat(String(s ?? '').trim().replace(/^"|"$/g, '').replace(',', '.'));
  const cols = lines[0].split(delim).map(s => s.trim().replace(/^"|"$/g, '').toLowerCase());
  let li = cols.findIndex(c => c.includes('lat') || c.includes('широт')), lo = cols.findIndex(c => c.includes('lon') || c.includes('lng') || c.includes('довгот') || c.includes('долгот')), di = cols.findIndex(c => /depth|глиб|глуб/.test(c)), start = 1;
  if (li < 0 || lo < 0 || di < 0) { if (Number.isFinite(num(cols[0]))) { li = 0; lo = 1; di = 2; start = 0; } else return null; }
  const feet = /ft|feet|фут/.test(cols[di] || ''), out = [];
  for (let i = start; i < lines.length; i++) { const c = lines[i].split(delim); const lat = num(c[li]), lon = num(c[lo]); let d = num(c[di]); if (![lat, lon, d].every(Number.isFinite)) continue; if (feet) d *= 0.3048; out.push({ lat, lon, depth: Math.abs(d) }); }
  return out;
}
function parseGPX(text) {
  const x = new DOMParser().parseFromString(text, 'application/xml'), out = [];
  x.querySelectorAll('trkpt,wpt,rtept').forEach(p => { const de = [...p.getElementsByTagName('*')].find(e => /depth$/i.test(e.localName)); const d = de ? Math.abs(parseFloat(de.textContent)) : NaN; if (Number.isFinite(d)) out.push({ lat: +p.getAttribute('lat'), lon: +p.getAttribute('lon'), depth: d }); });
  return out;
}
async function importFile(f) {
  if (!f) return;
  const text = await f.text();
  try {
    if (text.trimStart().startsWith('{')) {
      const j = JSON.parse(text); if (j.app !== 'karta-glybyn') throw 0;
      const have = new Set(PTS.map(p => p.u).filter(Boolean));
      const fresh = j.points.filter(p => !p.u || !have.has(p.u)).map(({ id, ...p }) => ({ ...p, u: p.u || uid() }));
      await db.addMany(fresh); await reloadMarks(); regSoon(); closeSheet(); toast(fresh.length ? 'Додано ' + fresh.length + ' міток' : 'Усі ці мітки вже є'); return;
    }
    const rows = /\.gpx$/i.test(f.name) || text.trimStart().startsWith('<') ? parseGPX(text) : parseCSV(text);
    if (!rows || !rows.length) throw 0;
    const a0 = areaAt(rows[0].lat, rows[0].lon), lvl = a0?.level ?? null, wm0 = waterMeta(rows[0].lat, rows[0].lon);
    // проріджуємо: не частіше однієї точки на ~8 м
    const seen = new Set(), pts = [];
    for (const r of rows) { const k = Math.round(r.lat * 12000) + ':' + Math.round(r.lon * 8000); if (seen.has(k)) continue; seen.add(k); pts.push({ type: 'depth', bulk: true, lat: r.lat, lon: r.lon, depth: r.depth, level: lvl, ...wm0, t: Date.now(), u: uid(), note: 'ехолот: ' + f.name }); }
    await db.addMany(pts); await reloadMarks(); regSoon(); closeSheet(); toast('Додано ' + pts.length + ' замірів з ехолота');
  } catch { toast('Не вдалося прочитати файл. Потрібен файл міток або CSV/GPX з ехолота.', 4500); }
}

/* ---------- фільтр карт ---------- */
$('#bMaps').onclick = () => {
  sheet(`<div class="hd"><h2>Карти</h2><button class="x" data-x aria-label="Закрити">×</button></div>
    <h3>Водойми</h3>
    <div class="list">${AREAS.map(a => `<div class="it"><label class="chk"><input type="checkbox" data-area="${a.id}" ${S.show.areas[a.id] !== false ? 'checked' : ''}> <span>${esc(a.name)}<br><span class="note">${esc(a.note || '')}</span></span></label><button class="btn sm" data-fly="${a.id}">Перейти</button></div>`).join('')}</div>
    <div class="row"><button class="btn" id="mLevel">Рівень води</button></div>
    <h3>Що показувати</h3>
    <div class="chips">
      <label class="chip"><input type="checkbox" data-l="depth" ${S.show.depth ? 'checked' : ''}>Глибини кольором</label>
      <label class="chip"><input type="checkbox" data-l="iso" ${S.show.iso ? 'checked' : ''}>Лінії глибин</label>
      <label class="chip"><input type="checkbox" data-l="dnums" ${S.show.dnums ? 'checked' : ''}>Цифри глибин на воді</label>
      <label class="chip"><input type="checkbox" data-l="legend" ${S.show.legend ? 'checked' : ''}>Шкала глибин збоку</label>
      <label class="chip"><input type="checkbox" data-l="places" ${S.show.places ? 'checked' : ''}>Населені пункти</label>
      <label class="chip"><input type="checkbox" data-l="roads" ${S.show.roads ? 'checked' : ''}>Дороги</label>
      <label class="chip"><input type="checkbox" data-l="poi" ${S.show.poi ? 'checked' : ''}>Затоки, пляжі, спуски, кемпінги</label>
      <label class="chip"><input type="checkbox" data-l="rus" ${S.show.rus ? 'checked' : ''}><i style="background:#7048e8"></i>Старе русло</label>
      <label class="chip"><input type="checkbox" data-l="brov" ${S.show.brov ? 'checked' : ''}><i style="background:#111"></i>Бровки й свали</label>
      <label class="chip"><input type="checkbox" data-l="pits" ${S.show.pits ? 'checked' : ''}><i style="background:#d6127e"></i>Ймовірні ями</label>
      <label class="chip"><input type="checkbox" data-l="spots" ${S.show.spots !== false ? 'checked' : ''}><i style="background:#0ca678"></i>Відомі рибні місця</label>
    </div>
    <h3>Підкладка</h3>
    <div class="seg3" id="baseSeg">${[['sat', 'Супутник'], ['relief', 'Рельєф'], ['osm', 'Схема']].map(([k, n]) => `<button data-b="${k}" aria-pressed="${S.base === k}">${n}</button>`).join('')}</div>
    <p class="note" id="satInfo"></p>
    <div class="row"><button class="btn" id="satMore">Докачати детальний супутник</button></div>
    <h3>Кольори глибин</h3>
    <div class="list">${Object.entries(PAL).map(([k, p]) => `<button class="pal" data-pal="${k}" aria-pressed="${S.pal === k}"><span>${p.name}</span><span class="pbar">${(p.c || p.smooth.map(x => x[1])).map(c => `<i style="background:${c}"></i>`).join('')}</span></button>`).join('')}</div>
    <h3>Швидкий перехід</h3>
    <div class="chips">${(window.__goto || []).map((g, i) => `<button class="chip b" data-goto="${i}">${esc(g[0])}</button>`).join('')}</div>`);
  $('#sheet').querySelectorAll('[data-area]').forEach(c => c.onchange = () => { S.show.areas[c.dataset.area] = c.checked; saveS(); refreshAreas(); });
  $('#sheet').querySelectorAll('[data-fly]').forEach(b => b.onclick = () => { const a = AREAS.find(x => x.id === b.dataset.fly); S.show.areas[a.id] = true; refreshAreas(); closeSheet(); setFollow(false); map.fitBounds(a.LL); });
  $('#sheet').querySelectorAll('[data-l]').forEach(c => c.onchange = () => { S.show[c.dataset.l] = c.checked; saveS(); refreshAreas(); syncRoads(); syncLabels(); drawNums(); drawSpots(); });
  $('#baseSeg').querySelectorAll('[data-b]').forEach(b => b.onclick = () => { S.base = b.dataset.b; saveS(); applyBase(); $('#baseSeg').querySelectorAll('[data-b]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
  $('#sheet').querySelectorAll('[data-pal]').forEach(b => b.onclick = async () => { S.pal = b.dataset.pal; saveS(); $('#sheet').querySelectorAll('[data-pal]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); for (const a of AREAS) await a.recolor(); refreshAreas(); });
  $('#satMore').onclick = () => cacheSat(16, true);
  $('#mLevel').onclick = () => openLevel();
  satInfo();
  $('#sheet').querySelectorAll('[data-goto]').forEach(b => b.onclick = () => { const g = window.__goto[+b.dataset.goto]; closeSheet(); setFollow(false); map.setView([g[1], g[2]], g[3] || 14); });
};
function applyBase() {
  if (baseLayer) { map.removeLayer(baseLayer); baseLayer = null; }
  if (S.base === 'sat') baseLayer = L.tileLayer(SAT_URL, { maxZoom: 18, maxNativeZoom: navigator.onLine ? 18 : Math.max(S.satZ || 15, 13), attribution: 'Супутник © Esri, Maxar' });
  if (S.base === 'osm') baseLayer = L.tileLayer(OSM_URL, { maxZoom: 18, maxNativeZoom: 18, attribution: '© OpenStreetMap' });
  baseLayer?.addTo(map);
  $('#bBase').textContent = { sat: 'Супутник', relief: 'Рельєф', osm: 'Схема' }[S.base];
}
window.addEventListener('online', () => { applyBase(); cacheSat(15); });
window.addEventListener('offline', applyBase);
function applyWater() { if (!$('#bWater')) { refreshAreas(); return; } $('#bWater').setAttribute('aria-pressed', String(S.water !== false)); $('#bWater').textContent = S.water !== false ? 'Вода: є' : 'Вода: сховано'; refreshAreas(); }
if ($('#bWater')) $('#bWater').onclick = () => { S.water = S.water === false; saveS(); applyWater(); toast(S.water ? 'Глибини показано' : 'Воду сховано: видно береги, пляжі й підходи'); };
$('#bBase').onclick = () => { S.base = { sat: 'relief', relief: 'osm', osm: 'sat' }[S.base]; saveS(); applyBase(); toast('Підкладка: ' + $('#bBase').textContent); };

/* ---------- супутник офлайн ---------- */
let satJob = null;
async function satInfo() {
  const el = $('#satInfo'); if (!el) return;
  if (satJob) { el.textContent = `Зберігаю супутник у телефон: ${satJob.done} з ${satJob.total}…`; return; }
  el.textContent = S.satZ ? `Супутник збережено для офлайну (деталізація ${S.satZ >= 16 ? 'висока' : 'середня'}). Без інтернету він показується вздовж водойм.` : 'Супутник ще не збережено. Він збережеться сам, коли застосунок відкрито з інтернетом.';
}
async function cacheSat(zmax, manual) {
  if (satJob || !navigator.onLine || !('caches' in window)) { if (manual && !navigator.onLine) toast('Потрібен інтернет (краще Wi-Fi)'); return; }
  if (!manual && (S.satZ || 0) >= zmax && S.satV === 2) return;
  let list; try { list = await getJSON('data/sat_tiles.json'); } catch { return; }
  const urls = [];
  for (const area of Object.values(list)) for (const [z, xs] of Object.entries(area)) if (+z <= zmax) for (const [x, y] of xs) urls.push(SAT_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y));
  if (manual && zmax >= 16 && !(await askConfirm(`Завантажити детальний супутник (~${Math.round(urls.length * 0.02)} МБ)? Краще через Wi-Fi.`, 'Завантажити', false))) return;
  try { await navigator.storage?.persist?.(); } catch {}
  const c = await caches.open('tiles'); satJob = { done: 0, total: urls.length, fail: 0 };
  $('#satBadge').classList.remove('hide');
  const work = async () => {
    while (urls.length) {
      const u = urls.pop();
      try { if (!(await c.match(u))) { const r = await fetch(u, { mode: 'no-cors' }); await c.put(u, r); } } catch { satJob.fail++; if (!navigator.onLine || satJob.fail > 60 && satJob.fail > satJob.done / 3) urls.length = 0; }
      satJob.done++;
      if (satJob.done % 25 === 0) { $('#satBadge').textContent = 'Супутник офлайн: ' + Math.round(satJob.done / satJob.total * 100) + '%'; satInfo(); }
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  const ok = satJob.done >= satJob.total && satJob.fail < satJob.total * 0.03; satJob = null; $('#satBadge').classList.add('hide');
  if (ok && navigator.onLine) { S.satZ = Math.max(S.satZ || 0, zmax); S.satV = 2; saveS(); toast('Супутник збережено: тепер він працює без інтернету'); }
  satInfo();
}

/* ---------- рівень води ---------- */
function openLevel(w) {
  w = w || curWater(); if (!w) return;
  const maxDrop = w.max, isDn = !!w.dn, npu = isDn ? w.a.levelCfg.npu : null;
  const dropTxt = dr => dr < 0.25 ? (isDn ? 'Повне водосховище' : 'Звичайний рівень') : 'Вода нижча ' + (isDn ? 'за повну' : 'за звичайну') + ' на ' + fmt(dr) + ' м';
  const wp = waterPicker(w, nw => openLevel(nw));
  sheet(`<div class="hd"><div><h2>Рівень води</h2><p class="note">Для кожної водойми рівень окремий.</p></div><button class="x" data-x aria-label="Закрити">×</button></div>
    ${wp.html}
    <div class="lvbox"><b id="lvT"></b><span id="lvS"></span></div>
    <div class="row" style="justify-content:center;flex-wrap:nowrap"><button class="btn" id="lvP" aria-label="Вода вища">Вище</button><input id="lvR" type="range" min="0" max="${maxDrop}" step="${isDn ? 0.5 : 0.25}" aria-label="На скільки вода нижча, м"><button class="btn" id="lvM" aria-label="Вода нижча">Нижче</button></div>
    <div class="row" style="justify-content:center"><button class="btn p" id="lvN">${isDn ? 'Повне' : 'Звичайний'}</button>${(isDn ? [2, 5, 10] : [0.5, 1, 1.5]).map(v => `<button class="btn" data-dr="${v}">−${fmt(v, v % 1 ? 1 : 0)} м</button>`).join('')}</div>
    <h3>Що це означає</h3>
    ${isDn ? `<p>Повне водосховище — коли вода стоїть на позначці <b>${fmt(npu, 0)} м над рівнем моря</b> (висота поверхні води). Взимку й навесні ГЕС спускає воду, і поверхня опускається на кілька метрів. Тоді всі глибини менші на стільки ж, а мілини біля берегів оголюються. У верхів'ях і затоках вода не зникає: Дністер і притоки знову течуть старим руслом. Точний рівень щодня публікує «Укргідроенерго» (Дністровська ГЕС).</p>` : `<p>Глибини цієї водойми показані для звичайного рівня. Якщо воду спустили або водойма обміліла (видно оголений берег), вкажіть, на скільки метрів вода нижча: глибини зменшаться, а мілини біля берега зникнуть.</p>`}
    <p class="note">Якщо не знаєте, залиште «${isDn ? 'Повне' : 'Звичайний'}».</p>`);
  wp.bind();
  let t = null;
  const show = () => { const dr = dropOf(w); $('#lvT').textContent = dropTxt(dr); $('#lvS').textContent = isDn ? `поверхня води: ${fmt(w.a.level)} м над рівнем моря` : esc(w.n); $('#lvR').value = dr; };
  const set = dr => { dr = Math.max(0, Math.min(maxDrop, Math.round(dr * 4) / 4)); if (isDn) S.levels[w.a.id] = npu - dr; else S.drops[w.id] = dr; show(); clearTimeout(t); t = setTimeout(async () => { if (isDn) { w.a.wgrid = null; await w.a.render(); } else w.a.bandLayer?.setStyle(f => w.a.bandStyle(f)); refreshAreas(); saveS(); if (NAV) computeRoute(); }, 200); };
  $('#lvR').oninput = e => set(+e.target.value);
  $('#lvM').onclick = () => set(dropOf(w) + (isDn ? 0.5 : 0.25)); $('#lvP').onclick = () => set(dropOf(w) - (isDn ? 0.5 : 0.25));
  $('#lvN').onclick = () => set(0); $('#sheet').querySelectorAll('[data-dr]').forEach(b => b.onclick = () => set(+b.dataset.dr));
  show();
}

/* ---------- довідка ---------- */
$('#bInfo').onclick = () => {
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  sheet(`<div class="hd"><h2>Про карту</h2><button class="x" data-x aria-label="Закрити">×</button></div>
    ${standalone ? '' : `<h3>Встановіть на iPhone</h3><div class="steps"><div><b>1</b>Натисніть «Поділитися» (квадрат зі стрілкою) внизу Safari.</div><div><b>2</b>Виберіть «На початковий екран» і «Додати».</div><div><b>3</b>Відкривайте карту з іконки «Глибини»: вона працює без інтернету.</div></div>`}
    <h3>Як читати</h3>
    <p>Кольори показують глибину смугами, як на ехолоті, а цифри на воді — глибину в метрах. Палітру й шкалу кольорів можна увімкнути в «Карти». Тонкі лінії — однакова глибина, товсті — кожні 10 м. <b style="color:#7048e8">Фіолетова лінія</b> — старе русло. <b>Чорний пунктир</b> — бровки русла, сірий точковий — крутий схил (свал). <b style="color:#d6127e">Рожеві кільця</b> — ймовірні ями. Торкніться води, щоб побачити глибину й поставити мітку. Рожева точка — ви.</p>
    <h3>Мітки</h3>
    <p>${Object.values(MT).map(t => `<b style="color:${t.color}">${t.name}</b> — ${t.hint}`).join('; ')}. Заміри з ехолота одразу уточнюють карту Дністра в радіусі ~100 м.</p>
    <h3>Звідки ями й бровки</h3><p>Їх розраховано з форми старого русла: ями — на зовнішніх вигинах русла (там течія вимивала дно), у місцях впадіння приток і в западинах мілководдя, видимих на зйомці SRTM. Бровки — край старого русла поряд із рівною затопленою заплавою. Це ймовірні місця, перевіряйте ехолотом і ставте свої мітки.</p>
    <h3>Звідки глибини</h3>
    <p><b>Детальні карти глибин.</b> У чотирьох місцях Дністра (Жванець–Хотин, мис Лука Врублівецька, Стара Ушиця й глибоке русло нижче) глибини взято з детальних карт ізобат: похибка близько ±1 м, сітка ~6 м. Довкола них розрахункову карту плавно уточнено, а берегову лінію всього водосховища вирівняно за OpenStreetMap.</p>
    <p><b>Хмельницьке водосховище.</b> Розподіл глибин (де глибше, де мілкіше) взято з кольорів карти глибин без цифр і переведено в метри за офіційною середньою глибиною 3,56 м. Це орієнтовно: найбільша глибина близько 7 м, ями — за кольорами.</p>
    <p><b>Дністровське водосховище.</b> Точних промірів у відкритому доступі немає, тому глибини розраховані. Мілководдя взято з космічної зйомки рельєфу SRTM 2000 року (вода тоді стояла на ~115,6 м). Глибше — з профілю Дністра до затоплення (від ~71 м біля греблі до ~121 м біля Атак) і зі схилів каньйону, продовжених під воду. Перевірка з офіційними даними: середня глибина 19,9 м проти 21 м (−5%), найбільша біля греблі 55 м проти 54 м (+3%), Бакотська затока 38 м проти 34 м (+13%).</p>
    <h3>Похибка за глибинами</h3>
    <div class="list"><div class="it"><span>0–5 м (мілководдя з космічної зйомки рельєфу)</span><b>±40%</b></div><div class="it"><span>5–10 м (схили, продовжені під воду)</span><b>±30%</b></div><div class="it"><span>10–20 м</span><b>±20%</b></div><div class="it"><span>20–35 м (стара заплава й русло)</span><b>±15%</b></div><div class="it"><span>понад 35 м (звірено з глибиною біля греблі)</span><b>±10%</b></div><div class="it"><span>Південний Буг, Карпівці (орієнтовна модель)</span><b>±50%</b></div></div>
    <p><b>Південний Буг.</b> Контури водойм взято з OpenStreetMap. Глибини орієнтовні: вони зростають від берега до середини й по старому руслу та розраховані за довідковими даними (Щедрівське водосховище: площа 13,3 км², об'єм 25,2 млн м³, середня глибина ≈ 1,9 м; Хмельницьке водосховище: 140 га, 5 млн м³, найбільша глибина 7,1 м, середня 3,56 м; верхів'я річки: 0,2–2,5 м). Похибка близько ±50%.</p>
    <h3>Відомі рибні місця</h3><p>Зелені позначки 🎣 — місця, які рибалки описують у відкритих джерелах (GoldFishNet, FishMap): там указано, яка риба ловиться. Сніжинки ❄ — офіційно визначені зимувальні ями на Бузі в Хмельницькому, де взимку лов обмежений. Загальні поради: судак тримається на глибинних бровках, сом — у затоплених руслах.</p>
    <p class="note">Замулення, затоплені дерева й будівлі не враховано. Карта не для судноводіння.</p>
    <h3>Резервна копія</h3><p class="note">Мітки зберігаються лише в цьому телефоні. «Мітки → Поділитися мітками» зберігає їх у файл.</p>
    <p class="note">Дані: SRTM (NASA), © учасники OpenStreetMap, супутник © Esri. Версія ${VERSION}.</p>`);
};


/* ---------- відомі рибні місця (з відкритих джерел) ---------- */
let SPOTS = [];
const spotLayer = L.layerGroup().addTo(map);
async function loadSpots() { try { SPOTS = await getJSON('data/spots.json'); } catch { SPOTS = []; } drawSpots(); }
function drawSpots() {
  spotLayer.clearLayers(); if (S.show.spots === false) return;
  for (const p of SPOTS) {
    const winter = p.k === 'winter';
    const m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', iconSize: null, html: `<div class="spotm${winter ? ' w' : ''}">${winter ? '❄' : '🎣'}</div>` }) }).addTo(spotLayer);
    m.on('click', () => {
      const r = depthAt(p.lat, p.lon), div = document.createElement('div'); div.className = 'dpop';
      div.innerHTML = `<b style="font-size:16px">${esc(p.n)}</b>${r && Number.isFinite(r.d) ? `<br><span class="note">глибина поруч ${dTxt(r)}</span>` : ''}<br><b>Риба:</b> ${esc(p.fish)}<br>${esc(p.t)}<br><a href="${esc(p.src)}" target="_blank" rel="noopener">Джерело</a><br>`;
      const g = document.createElement('button'); g.className = 'btn sm p'; g.textContent = 'Маршрут сюди'; g.onclick = () => { map.closePopup(); navTo(L.latLng(p.lat, p.lon), p.n); };
      div.appendChild(g); L.DomEvent.disableClickPropagation(div);
      L.popup().setLatLng([p.lat, p.lon]).setContent(div).openOn(map);
    });
  }
}

/* ---------- пошук риби: місця стоянки й годування ---------- */
// загальні знання рибалок про поведінку риби; st — наскільки підходить тип місця
const FISH = {
  pike: { n: 'Щука', c: '#2f9e44', s: 'Щ', root: ['щук'],
    rest: { d: [1, 5], ideal: [1.5, 3.5], st: { bush: 1, edgeS: 0.85, brov: 0.55, confl: 0.6, spot: 0.5, pit: 0.3 }, tip: 'у засідці біля кущів, коряжника, трави на 1,5–3,5 м' },
    feed: { d: [0.5, 4], ideal: [0.8, 2.5], st: { edgeS: 1, bush: 0.9, confl: 0.8, brov: 0.5, spot: 0.5 }, tip: 'на мілинах і виходах із заток, де малек, 0,8–2,5 м' } },
  zander: { n: 'Судак', c: '#e8590c', s: 'С', root: ['судак'],
    rest: { d: [6, 20], ideal: [8, 14], st: { pit: 1, bend: 0.95, brov: 0.85, sch: 0.8, confl: 0.85, stone: 0.8, spot: 0.5 }, tip: 'вдень у ямах і під бровками на 8–14 м, твердий ґрунт' },
    feed: { d: [2, 9], ideal: [3, 7], st: { brov: 1, sch: 0.9, edgeS: 0.7, stone: 0.8, spot: 0.5 }, tip: 'ввечері й уночі виходить на верх бровок і мілини 3–7 м' } },
  perch: { n: 'Окунь', c: '#f59f00', s: 'О', root: ['окун'],
    rest: { d: [3, 10], ideal: [4, 8], st: { brov: 1, stone: 1, sch: 0.8, pit: 0.6, bush: 0.7, spot: 0.5 }, tip: 'зграями біля бровок і каміння на 4–8 м' },
    feed: { d: [1, 5], ideal: [1.5, 4], st: { edgeS: 1, brov: 0.85, bush: 0.8, stone: 0.8, spot: 0.5 }, tip: 'ганяє малька на мілинах і верхах бровок 1,5–4 м («котли»)' } },
  white: { n: 'Біла риба (лящ, плітка)', c: '#868e96', s: 'Б', root: ['лящ', 'плітк', 'плотв', 'густер', 'рибець', 'краснопір'],
    rest: { d: [5, 16], ideal: [6, 12], st: { pit: 1, bend: 0.95, confl: 0.8, brov: 0.6, spot: 0.5 }, tip: 'вдень у ямах з рівним дном на 6–12 м' },
    feed: { d: [2.5, 9], ideal: [3, 6], st: { brov: 1, sch: 0.8, edgeS: 0.8, pit: 0.5, spot: 0.5 }, tip: 'годується на бровках і схилах 3–6 м, особливо зранку' } },
  asp: { n: 'Жерех', c: '#7048e8', s: 'Ж', root: ['жерех'],
    rest: { d: [2, 7], ideal: [2.5, 5], st: { flow: 1, confl: 0.9, brov: 0.7, pit: 0.5, spot: 0.5 }, tip: 'під течією біля бровок і злиття русел на 2,5–5 м' },
    feed: { d: [0.5, 3.5], ideal: [0.8, 2.5], st: { flow: 1, edgeS: 0.9, confl: 0.9, brov: 0.5, spot: 0.5 }, tip: 'б\'є малька на мілинах із течією, біля поверхні' } },
  catfish: { n: 'Сом', c: '#212529', s: 'Сом', root: ['сом'],
    rest: { d: [10, 50], ideal: [14, 30], st: { pit: 1, bend: 1, confl: 0.85, rus: 0.8, snag: 0.7, spot: 0.5 }, tip: 'вдень у глибоких ямах і затопленому руслі 14–30 м' },
    feed: { d: [3, 12], ideal: [4, 9], st: { brov: 1, sch: 0.8, edgeS: 0.6, bend: 0.7, spot: 0.5 }, tip: 'уночі виходить на бровки й мілини 4–9 м' } },
  carp: { n: 'Короп (сазан, амур)', c: '#8d5524', s: 'К', root: ['короп', 'сазан', 'карп', 'амур', 'товстолоб'],
    rest: { d: [2, 8], ideal: [3, 6], st: { pit: 1, bend: 0.8, brov: 0.6, snag: 0.7, spot: 0.5 }, tip: 'вдень у ямах, старому руслі й біля коряжника 3–6 м' },
    feed: { d: [1, 4], ideal: [1.5, 3], st: { edgeS: 1, bush: 0.9, brov: 0.6, spot: 0.5 }, tip: 'годується на рівному дні біля очерету й на кормових «столах» 1,5–3 м, зранку й увечері' } },
  crucian: { n: 'Карась (лин)', c: '#c2255c', s: 'Кр', root: ['карас', 'лин'],
    rest: { d: [1, 4], ideal: [1.5, 3], st: { bush: 1, edgeS: 0.8, pit: 0.4, spot: 0.5 }, tip: 'біля очерету, латаття й у затоках 1,5–3 м, мулисте дно' },
    feed: { d: [0.6, 2.5], ideal: [0.8, 1.8], st: { bush: 1, edgeS: 0.9, spot: 0.5 }, tip: 'на мілководді біля трави й очерету 0,8–1,8 м' } },
};
// яка риба ловиться в кожній водоймі (за відкритими джерелами; де їх немає — типовий склад ставків області)
const WFISH = [
  [/^dn$/, ['pike', 'zander', 'perch', 'white', 'asp', 'catfish', 'carp', 'crucian'], 'Чернівецький рибоохоронний патруль: близько 74 видів; для рибалки — щука, судак, окунь, лящ, плітка, жерех, сом, сазан, карась.'],
  [/Щедрів/, ['pike', 'perch', 'white', 'carp', 'crucian', 'catfish'], 'Рибалки (Летичів, rivnefish, Fisher Go): головний трофей — щука; також короп, карась, лящ, плітка, краснопірка, сом.'],
  [/Новокостянтин/, ['pike', 'zander', 'perch', 'white', 'carp', 'crucian'], 'GoldFishNet: щука, судак, окунь, лящ, плітка, короп, карась, уклейка.'],
  [/Хмельницьке/, ['pike', 'zander', 'perch', 'white', 'carp', 'crucian'], 'Дані по Бугу в межах Хмельницького: щука, судак, окунь, плітка, лящ, карась, короп. Окремого переліку для водосховища не знайдено.'],
  [/Сандрац/, ['pike', 'perch', 'white', 'carp', 'crucian'], 'GoldFishNet (Широка Гребля): щука, окунь, лящ, плітка, короп, карась.'],
  [/Царськ/, ['pike', 'zander', 'perch', 'white', 'carp', 'crucian'], 'GoldFishNet: щука, судак, окунь, плітка, краснопірка, короп, товстолоб, карась.'],
  [/Давидків/, ['pike', 'perch', 'white', 'carp', 'crucian'], 'GoldFishNet: щука, окунь, плітка, короп, товстолоб, білий амур, карась.'],
  [/Ружичн/, ['pike', 'catfish', 'carp', 'crucian'], 'GoldFishNet (Ружична): щука, сом, короп, товстолоб, білий амур, карась.'],
  [/Південний Буг/, ['pike', 'perch', 'white', 'carp', 'crucian'], 'Рибалки (Хмельницький, Меджибіж): щука, окунь, плітка, карась, короп; у місті є офіційні зимувальні ями.'],
];
function waterFish(W) {
  const r = W && WFISH.find(([re]) => re.test(W.dn ? 'dn' : W.n));
  return r ? { keys: r[1], src: r[2], known: true } : { keys: ['pike', 'perch', 'white', 'carp', 'crucian'], src: 'Точних даних про цю водойму немає. Показано типову рибу ставків і водосховищ Хмельниччини: щука, окунь, плітка, короп, карась.', known: false };
}
const fishLayer = L.layerGroup().addTo(map);
let fishWater = null, HAB = null;
const FS = () => (S.fish ||= { keys: [], mode: 'both' });
// вага ознак місця для кожної риби: brov — бровка (перепад), steep — свал, pit — яма/русло, flat — рівне дно, near — біля берега (трава, кущі), flow — течія
const FW = {
  pike:    { rest: { near: 1, flat: 0.7, brov: 0.5 },             feed: { flat: 1, near: 0.85, brov: 0.6 } },
  zander:  { rest: { pit: 1, steep: 0.9, brov: 0.8 },             feed: { brov: 1, steep: 0.75, flat: 0.4 } },
  perch:   { rest: { brov: 1, steep: 0.85, pit: 0.6 },            feed: { brov: 0.9, flat: 0.8, near: 0.6 } },
  white:   { rest: { pit: 1, flat: 0.65 },                         feed: { brov: 0.9, flat: 0.8, steep: 0.5 } },
  asp:     { rest: { flow: 1, brov: 0.7, pit: 0.5 },               feed: { flow: 1, flat: 0.75, brov: 0.5 } },
  catfish: { rest: { pit: 1, steep: 0.75 },                        feed: { brov: 1, steep: 0.6, flat: 0.3 } },
  carp:    { rest: { pit: 1, flat: 0.6, near: 0.5 },               feed: { near: 1, flat: 0.9, brov: 0.6 } },
  crucian: { rest: { near: 1, flat: 0.8, pit: 0.4 },               feed: { near: 1, flat: 0.9 } },
};
async function loadHab() { try { HAB = await getJSON('data/hab.json'); } catch { HAB = null; } }
const clamp01 = v => Math.max(0, Math.min(1, v));
function depthScore(M, d) { const [a, b] = M.d, [ia, ib] = M.ideal; if (d >= ia && d <= ib) return 1; if (d >= a && d < ia) return 0.35 + 0.65 * (d - a) / (ia - a); if (d > ib && d <= b) return 0.35 + 0.65 * (b - d) / (b - ib); return 0; }
// точки сітки умов (крок ~100 м на Дністрі, ~35 м на Бузі) для вибраної водойми
function habPoints(W0) {
  const out = []; if (!HAB) return out;
  if (W0.dn) {
    const a = W0.a, v = HAB.dn.v, lvl = a.level;
    for (let i = 0; i < v.length; i += 7) {
      const S0 = Math.max(a.levelCfg.npu, v[i + 3]), d = Math.max(lvl, v[i + 3]) - (S0 - a.corrD0(v[i], v[i + 1], S0 - v[i + 2])); if (!(d > 0.3)) continue;
      out.push({ lat: v[i], lon: v[i + 1], d, a, brov: clamp01((v[i + 4] - 0.07) / 0.1), steep: clamp01((v[i + 4] - 0.18) / 0.15), pit: clamp01(v[i + 5] / 6), flat: v[i + 4] < 0.05 ? 1 : clamp01((0.1 - v[i + 4]) / 0.05), shore: v[i + 6], flow: v[i + 3] > lvl - 0.5 ? 1 : 0 });
    }
  } else {
    const v = HAB.bug.v, drop = S.drops[W0.id] || 0;
    for (let i = 0; i < v.length; i += 8) {
      if (v[i + 3] !== W0.id) continue;
      const d = W0.a.corrD0(v[i], v[i + 1], v[i + 2], W0.id) - drop; if (!(d > 0.3)) continue;
      out.push({ lat: v[i], lon: v[i + 1], d, a: W0.a, brov: clamp01((v[i + 4] - 0.012) / 0.015), steep: clamp01((v[i + 4] - 0.03) / 0.03), pit: clamp01(v[i + 5] / 0.6), flat: v[i + 4] < 0.008 ? 1 : clamp01((0.02 - v[i + 4]) / 0.012), shore: v[i + 6], flow: v[i + 7] });
    }
  }
  return out;
}
function habScore(key, mode, p, marks, wmax) {
  const F = FISH[key], W = FW[key][mode]; let M = F[mode];
  // мілка водойма: риба тримається в найглибших для неї місцях — шкалу глибин стискаємо під цю водойму
  if (wmax && wmax < M.d[1]) { const k = Math.max(0.12, wmax / M.d[1]); M = { d: [M.d[0] * k, M.d[1] * k], ideal: [M.ideal[0] * k, M.ideal[1] * k] }; }
  const ds = depthScore(M, p.d); if (!ds) return 0;
  const near = p.shore >= 12 && p.shore <= 130 ? 1 : p.shore < 12 ? 0.3 : clamp01(1 - (p.shore - 130) / 200);
  const f = { brov: p.brov, steep: p.steep, pit: p.pit, flat: p.flat, near, flow: p.flow };
  let st = 0, why = '';
  for (const [k, w] of Object.entries(W)) { const v = w * (f[k] || 0); if (v > st) { st = v; why = k; } }
  let bonus = 0;
  for (const m of marks) if (Math.abs(m.lat - p.lat) < 0.002 && Math.abs(m.lon - p.lon) < 0.003 && map.distance([m.lat, m.lon], [p.lat, p.lon]) < 200) bonus = Math.max(bonus, F.root.some(r => (m.fish || '').toLowerCase().includes(r)) ? 0.2 : 0.05);
  return { sc: Math.min(0.95, 0.5 * ds + 0.45 * st + bonus), why, ds, st, bonus };
}
const WHY = { brov: 'бровка (перепад глибини)', steep: 'свал (крутий схил)', pit: 'яма / старе русло', flat: 'рівне дно', near: 'біля берега (трава, кущі)', flow: 'течія' };
let FISHPTS = [];
// менше значків при віддаленні карти: лише найімовірніші
function syncFish() {
  const z = map.getZoom(), vb = map.getBounds().pad(0.3), tot = z >= 14 ? 1e9 : z >= 13 ? 200 : z >= 12 ? 100 : 50;
  // найкращі місця кожного виду серед видимих на екрані (а не серед усієї водойми)
  const seen = {}; let groups = 0; for (const c of FISHPTS) { const g = c.key + c.mode; if (!(g in seen)) { seen[g] = 0; groups++; } }
  const per = tot >= 1e9 ? 1e9 : Math.max(4, Math.ceil(tot / Math.max(1, groups)));
  for (const c of FISHPTS) {
    const g = c.key + c.mode, inV = vb.contains([c.lat, c.lon]), on = inV && seen[g] < per; if (inV) seen[g]++;
    if (on && !c.m) c.m = L.marker([c.lat, c.lon], { icon: fishIcon(c.F, c.mode, Math.round(c.sc * 100)), riseOnHover: true }).on('click', () => fishPopup(c, c.F));
    if (!c.m) continue;
    if (on && !fishLayer.hasLayer(c.m)) fishLayer.addLayer(c.m); if (!on && fishLayer.hasLayer(c.m)) fishLayer.removeLayer(c.m);
  }
}
map.on('zoomend moveend', () => syncFish());
const fishIcon = (F, mode, pct) => L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: `<div class="fdot ${mode}" style="--c:${F.c};opacity:${0.6 + 0.4 * clamp01((pct - 60) / 30)}" title="${F.n} ${pct}%"><svg viewBox="0 0 28 16" aria-hidden="true"><path d="M2 8c4-6 13-7 18-2l5-4v12l-5-4c-5 5-14 4-18-2z" fill="#fff"/></svg><b>${F.s}</b></div>` });
function runFish() {
  fishLayer.clearLayers(); FISHPTS = [];
  const fs = FS(); if (!fs.keys.length || !HAB) return [];
  if (fishAll) {
    const list = WATERS().filter(w => w.dn || w.ha >= 1);
    for (const w of list) { const one = runFishOne(w, fs, true); FISHPTS = FISHPTS.concat(one); }
    FISHPTS.sort((x, y) => y.sc - x.sc);
    for (const c of FISHPTS) { const F = FISH[c.key]; c.label = WHY[c.why] || ''; c.F = F; }
    syncFish(); return FISHPTS;
  }
  const W0 = fishWater || curWater(); if (!W0) return [];
  FISHPTS = runFishOne(W0, fs, false);
  FISHPTS.sort((x, y) => y.sc - x.sc);
  for (const c of FISHPTS) { const F = FISH[c.key]; c.label = WHY[c.why] || ''; c.F = F; }
  syncFish();
  return FISHPTS;
}
let fishAll = false;
const FISH_MIN = 0.7;          // показуємо місця з ймовірністю від 70%
function runFishOne(W0, fs, all) {
  let out = [];
  const pts = habPoints(W0), marks = PTS.filter(p => !p.bulk && (p.type === 'fish' || p.type === 'spot'));
  const minBoat = W0.dn ? 40 : 15, gap = W0.dn ? 800 : 220, cap = Infinity;   // лише найкращі: глибина ідеальна + виразна ознака місця, не частіше ніж через gap
  const modes = fs.mode === 'both' ? ['rest', 'feed'] : [fs.mode];
  const here = waterFish(W0).keys;
  for (const key of fs.keys) for (const mode of modes) {
    if (all && !here.includes(key)) continue;           // у режимі «усі водойми» — лише підтверджена риба
    const sc = [];
    for (const p of pts) { if (p.shore < minBoat) continue; const r = habScore(key, mode, p, marks, W0.dn ? 0 : W0.max * W0.a.kAt(0, 0, W0.id) - (S.drops[W0.id] || 0)); if (r && r.sc >= FISH_MIN && (r.ds >= 0.85 && r.st >= 0.75 * Math.max(...Object.values(FW[key][mode])) || r.bonus >= 0.2)) sc.push({ ...p, sc: r.sc, why: r.why, key, mode }); }
    sc.sort((x, y) => y.sc - x.sc);
    const kept = [];
    const cellD = gap / 111320, grid = new Map();
    for (const c of sc) {
      const gx = Math.floor(c.lon / (cellD * 1.5)), gy = Math.floor(c.lat / cellD); let ok = true;
      for (let dx = -1; dx <= 1 && ok; dx++) for (let dy = -1; dy <= 1 && ok; dy++) for (const t of grid.get((gx + dx) + ':' + (gy + dy)) || []) if (map.distance([t.lat, t.lon], [c.lat, c.lon]) <= gap) { ok = false; break; }
      if (!ok) continue; kept.push(c); const k = gx + ':' + gy; (grid.get(k) || grid.set(k, []).get(k)).push(c);
    }
    out = out.concat(kept);
  }
  return out;
}
/* ---------- довідка по рибі: поведінка, погода, приманки (з відкритих джерел) ---------- */
const GUIDE = {
  pike: { t: [8, 17], time: 'світанок і перед заходом сонця; в холодній воді — увесь день',
    good: 'падіння тиску перед дощем (жор), стабільна погода; найагресивніша восени при воді 10–12 °C',
    bad: 'вода 18–22 °C — клює слабше, лише на зорях; сильний шторм припиняє клювання',
    bait: 'блешні (коливалки, обертові), воблери, силікон, живець; восени — великі приманки біля дна',
    col: 'холодна вода — яскраві «кислотні»; сонячні дні та початок осені — натуральні',
    src: [['Коли клює щука (svitstyle)', 'https://www.svitstyle.com.ua/?p=33862'], ['Приманки на щуку восени (24 Канал)', 'https://24tv.ua/agro24/ru/primanki-na-shhuku-osenju-kak-rybachit-na-shhuku-pravilno-gde-lovit-rybu-agro-24_n2931983']] },
  zander: { t: [8, 22], time: 'ранок і вечір; уночі виходить на мілини й коси',
    good: 'спокійна погода, стабільний тиск; осінній жор перед холодами',
    bad: 'різкі зміни погоди; мулисте дно — тримається твердого (пісок, черепашник, камінь, глина)',
    bait: 'джиг: віброхвости й твістери 7–12 см, ступінчасте проведення з паузами біля дна (часто б\'є на падінні)',
    col: 'за прозорістю води й освітленням: каламутна вода й похмуро — яскравіші, ясна вода й сонце — натуральні',
    src: [['Як ловити судака: снасті й приманки (E1)', 'https://www.e1.ru/text/entertainment/2025/12/08/76158068/'], ['Ловля судака на джиг', 'https://poradu.pp.ua/tehnka-tehnologyi/print:page,1,14266-lovlya-sudaka-na-dzhig-tehnka-lovu-sudaka-na-dzhig.html']] },
  perch: { t: [10, 22], time: 'великий — вранці (6–10) і ввечері до сутінків; дрібний — увесь день',
    good: 'стабільний тиск, потепління; сонце або дрібний мрячний дощ',
    bad: 'різкі зміни погоди; сильна спека — йде на глибину',
    bait: 'дрібний силікон (віброхвости, твістери), мікроджиг, блешні, живець',
    col: 'каламутна вода або сутінки — контрастні «кислотні» (лимонний, салатовий, помаранчевий)',
    src: [['Як ловити окуня (Спортмастер, з фото)', 'https://www.sportmaster.ru/media/articles/kak-lovit-okunya/'], ['Окунь: снасті, техніка, приманки', 'https://weekend.rambler.ru/crazy-world/56620287-kak-lovit-okunya-snasti-sposoby-lovli-tehnika-mesta-obitaniya/']] },
  white: { t: [12, 24], time: 'зранку; у спеку — вночі',
    good: 'стабільна погода; лящ жирує через ~2 тижні після нересту і до сильної спеки',
    bad: 'сильна спека вдень; у холодній воді — менше корму й ароматизаторів',
    bait: 'фідер і поплавок: черв\'як, опариш, мотиль, перловка; прикормка з частинками',
    col: 'прикормка: у холодній воді помірно і без надлишку ароматів',
    src: [['Календар рибалки: лящ, плітка (Главред)', 'https://glavred.net/life/amp-kalendar-ribalki-na-listopad-u-yaki-dni-shukati-shchuku-ta-sudaka-10805705.html'], ['Ловля фідером навесні (з фото)', 'https://www.sportmaster.ru/media/articles/lovlya-na-fider-vesnoy/']] },
  asp: { t: [12, 24], time: 'вдень (денний хижак); «котли» видно здалеку за чайками',
    good: 'тепла сонячна погода; перекати з кам\'янистим дном і різким переходом на глибину',
    bad: 'дуже обережний: шум, тінь від човна',
    bait: 'кастмастер і пількери, поппери влітку, стрімери, раттліни; далекий закид',
    col: 'переважно сріблясті блешні',
    src: [['Найкращі блешні на жереха (з фото)', 'https://www.expertcen.ru/article/ratings/luchshie-blesny-na-zhereha.html'], ['Жерехові котли', 'https://cyclowiki.org/wiki/%D0%96%D0%B5%D1%80%D0%B5%D1%85%D0%BE%D0%B2%D1%8B%D0%B5_%D0%BA%D0%BE%D1%82%D0%BB%D1%8B']] },
  catfish: { t: [18, 28], time: 'пізно ввечері й уночі до ранку; полює із засідки',
    good: 'тепла вода (квок — краще від 20 °C); ями, корчі, бровки, затоплені дерева',
    bad: 'похолодання; мілини',
    bait: 'живець (плітка, карась, уклейка), шматки риби чи м\'яса, великий силікон; квок; плавне проведення без різких ривків',
    col: '—',
    src: [['Ловля сома на квок', 'https://www.fishingworldguide.com/ru/techniques/catfish-clonk'], ['Як ловити сома: снасті', 'https://poradu.pp.ua/krasa-zdorovya/print:page,1,14714-yak-loviti-soma-ribolovlya-na-soma-snast.html']] },
  carp: { t: [12, 26], time: 'ранок і вечір; у спеку — ніч',
    good: 'навесні — коли мілини прогріються до 10–12 °C; навітряний берег із теплою водою',
    bad: 'після сильних опадів, різких змін погоди та сильної спеки',
    bait: 'кукурудза, бойли, черв\'як, опариш, перловка, горох, тісто, картопля; восени — каші з борошна й круп',
    col: 'аромати: навесні — часник; у червні — рослинні й солодкуваті',
    src: [['На що клює короп (Вікна)', 'https://vikna.tv/styl-zhyttya/na-shho-klyuye-korop-najkrashhi-prymanky/'], ['Короп у червні (Главред)', 'https://glavred.net/life/amp-opytnye-rybaki-budut-zavidovat-kak-nalovit-goru-karpov-v-iyune-10770695.html']] },
  crucian: { t: [10, 25], time: 'ранок — найкраще',
    good: 'тепла стабільна погода, легкий вітер, невелика хмарність; літній дощ',
    bad: 'північний чи східний вітер; гроза й різке падіння тиску; вода нижче 8 °C',
    bait: 'черв\'як, кукурудза, мотиль, опариш, перловка; готова прикормка для карася',
    col: 'тихо: карась лякається звуку човна й брязкоту',
    src: [['Коли клює карась (Engage)', 'https://engage.org.ua/?p=19433'], ['На що клює карась улітку (Вікна)', 'https://vikna.tv/styl-zhyttya/podorozhi/na-shho-klyuye-karas-vlitku/']] },
};
const COLOR_RULE = 'Загальне правило кольору: похмуро або каламутна вода — світліші, помітніші; сонце й прозора вода — темніші, натуральні.';
const COLOR_SRC = ['Як вибрати колір м\'яких приманок (Salmo)', 'https://salmo.by/info/techniques/kak_vybrat_tsvet_myagkikh_primanok'];

/* ---------- погода й клювання сьогодні (Open-Meteo, без ключа) ---------- */
let WX = null, WX_ERR = false;
async function loadWx(w) {
  const c = w.dn ? [48.6, 27.0] : w.c;
  const key = c.map(v => v.toFixed(1)).join(','), cached = S.wx && S.wx[key];
  if (cached && Date.now() - cached.at < 3 * 3600e3) return (WX = cached);
  if (!navigator.onLine) return (WX = cached || null);
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${c[0]}&longitude=${c[1]}&current=temperature_2m,pressure_msl,wind_speed_10m,wind_direction_10m,cloud_cover,precipitation&hourly=pressure_msl&daily=temperature_2m_mean&past_days=7&forecast_days=1&wind_speed_unit=ms&timezone=auto`;
    const j = await (await fetch(u)).json(), cur = j.current, hp = j.hourly.pressure_msl, ht = j.hourly.time;
    const nowI = ht.findIndex(t => t >= cur.time.slice(0, 13)) || hp.length - 1, p24 = hp[Math.max(0, nowI - 24)];
    const tm = j.daily.temperature_2m_mean.filter(Number.isFinite), water = tm.slice(-7).reduce((a, b) => a + b, 0) / Math.max(1, tm.slice(-7).length);
    WX = { at: Date.now(), t: cur.temperature_2m, p: cur.pressure_msl, dp: cur.pressure_msl - p24, wind: cur.wind_speed_10m, wdir: cur.wind_direction_10m, cloud: cur.cloud_cover, rain: cur.precipitation, water: Math.max(4, water) };   // глибока водойма взимку не холодніша за ~4 °C
    (S.wx ||= {})[key] = WX; saveS(); return WX;
  } catch { WX_ERR = true; return (WX = cached || null); }
}
function bite(key, wx) {
  const g = GUIDE[key]; if (!g || !wx) return null;
  let s = 0; const why = [];
  const w = wx.water;
  if (w >= g.t[0] && w <= g.t[1]) { s += 2; why.push('вода в межах активності'); } else if (w < g.t[0] - 4 || w > g.t[1] + 4) { s -= 2; why.push(w < g.t[0] ? 'вода для неї холодна' : 'вода для неї тепла'); } else { why.push('вода на межі активності'); }
  if (Math.abs(wx.dp) < 3) { s += 1; why.push('тиск стабільний'); }
  else if (wx.dp <= -4) { if (key === 'pike') { s += 1; why.push('тиск падає — щука часто жирує перед дощем'); } else if (key === 'carp' || key === 'crucian') { s -= 2; why.push('тиск різко падає — мирна риба втрачає апетит'); } else { s -= 1; why.push('тиск різко падає'); } }
  else if (wx.dp >= 4) { s -= 1; why.push('тиск різко росте'); }
  if (wx.wind > 12) { s -= 2; why.push('сильний вітер/шторм'); } else if (wx.wind >= 1 && wx.wind <= 6) { s += 1; why.push('легкий вітер'); }
  if (key === 'crucian' && wx.wind > 2 && ((wx.wdir >= 315 || wx.wdir <= 45) || (wx.wdir >= 45 && wx.wdir <= 135))) { s -= 1; why.push('північний/східний вітер — карась гірше клює'); }
  if (wx.t >= 28 && ['carp', 'perch', 'white', 'pike'].includes(key)) { s -= 1; why.push('спека — краще на зорях або вночі'); }
  if (w < 6 && ['perch', 'white', 'pike', 'zander'].includes(key)) { s = Math.max(s, 1); why.unshift('зимовий сезон: клює повільно, біля дна, на зимувальних ямах і бровках; найкраще — у стабільні морози, після відлиги гірше'); }
  const lvl = s >= 3 ? ['добре', '#2b8a3e'] : s >= 1 ? ['середньо', '#e67700'] : ['слабо', '#c92a2a'];
  return { lvl: lvl[0], c: lvl[1], why: why.join(', ') };
}
function colorTip(wx) {
  if (!wx) return COLOR_RULE;
  const t = [];
  if (wx.water < 10) t.push('вода холодна — яскраві «кислотні» кольори');
  t.push(wx.cloud >= 70 ? 'похмуро — світліші, помітніші' : wx.cloud <= 30 ? 'сонячно — темніші, натуральні' : 'мінлива хмарність — пробуйте і натуральні, і яскраві');
  return 'Колір сьогодні: ' + t.join('; ') + '. Каламутна вода — ще помітніші.';
}
function guideHtml(key) {
  const g = GUIDE[key]; if (!g) return '';
  return `<div class="note" style="margin-top:6px"><b>Коли:</b> ${esc(g.time)}<br><b>Добре:</b> ${esc(g.good)}<br><b>Погано:</b> ${esc(g.bad)}<br><b>На що:</b> ${esc(g.bait)}${g.col !== '—' ? `<br><b>Кольори:</b> ${esc(g.col)}` : ''}<br>${g.src.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(n)}</a>`).join(' · ')}</div>`;
}

function fishPopup(c, F) {
  const M = F[c.mode], ctr = lastPos || map.getCenter();
  const div = document.createElement('div'); div.className = 'dpop';
  div.innerHTML = `<b style="font-size:16px;color:${F.c}">${esc(F.n)}</b> · ${c.mode === 'feed' ? 'місце годування' : 'місце стоянки'}<br>Ймовірність: <b>${Math.round(c.sc * 100)}%</b><br>${esc(c.label)} · глибина ${fmt(c.d)} м ±${errPct(c.a, c.d, c.lat, c.lon)}%<br><span class="note">${esc(M.tip)}. ${fmtDist(map.distance(ctr, [c.lat, c.lon]))} від ${lastPos ? 'вас' : 'центру карти'}.</span><br>`;
  const g = document.createElement('button'); g.className = 'btn sm p'; g.textContent = 'Маршрут сюди'; g.onclick = () => { map.closePopup(); navTo(L.latLng(c.lat, c.lon), F.n + ' · ' + (c.mode === 'feed' ? 'годування' : 'стоянка')); };
  const bt = bite(c.key, WX);
  div.insertAdjacentHTML('beforeend', (bt ? `<div style="margin-top:6px">Клювання сьогодні: <b style="color:${bt.c}">${bt.lvl}</b> <span class="note">(${esc(bt.why)})</span></div>` : '') + guideHtml(c.key));
  div.appendChild(g); L.DomEvent.disableClickPropagation(div);
  L.popup({ maxWidth: 320 }).setLatLng([c.lat, c.lon]).setContent(div).openOn(map);
}
$('#bFish').onclick = () => {
  const fs = FS();
  // водойма — та, яку зараз видно на карті (а не обрана колись раніше)
  if (!fishAll) fishWater = viewWater() || fishWater;
  const pickAll = () => { fs.keys = [...waterFish(fishWater).keys]; };
  let firstTap = true;
  if (!fs.keys.length) pickAll();                     // вибір користувача не скидаємо
  const wp = waterPicker(fishWater, nw => { fishWater = nw; fishAll = false; WX = null; loadWx(nw).then(() => drawWx?.()); const b = $('#fAll'); if (b) b.textContent = 'Шукати в усіх водоймах одразу'; if (!fs.keys.length) pickAll(); drawKeys(); apply(); });
  sheet(`<div class="hd"><div><h2>Риба</h2><p class="note">Виберіть водойму й одну або кілька риб: на карті з'являться всі ймовірні місця їх стоянки й годування в цій водоймі.</p></div><button class="x" data-x aria-label="Закрити">×</button></div>
    ${wp.html}
    <div class="row"><button class="btn" id="fAll">${fishAll ? '✓ Усі водойми одразу' : 'Шукати в усіх водоймах одразу'}</button></div>
    <p class="note" id="fHere"></p>
    <div id="fWx" class="note"></div>
    <div class="chips" id="fKeys"></div>
    <div class="seg3" id="fMode">${[['rest', 'Стоянки'], ['feed', 'Годування'], ['both', 'Усе']].map(([k, n]) => `<button data-m="${k}" aria-pressed="${fs.mode === k}">${n}</button>`).join('')}</div>
    <div class="row"><button class="btn" id="fClear">Прибрати з карти</button></div>
    <div id="fishRes"></div>
    <details class="note"><summary>Як рахується ймовірність</summary><p>Це оцінка, а не гарантія. Застосунок сам перебирає всю водойму (точки кожні ~100 м на Дністрі й ~35 м на Бузі) і для кожної точки порівнює умови з тим, що любить риба: глибину (половина оцінки), перепад глибини — бровку чи свал, яму або старе русло, рівне дно, відстань до берега (трава, кущі), течію. Відкриті джерела тут не використовуються; добавку дають лише ваші мітки «Рибне місце» з цією рибою поруч. Показано найкращі місця з оцінкою від 60%, у відкритій воді (для ловлі з човна). Суцільна рамка значка — стоянка (де риба стоїть удень), пунктирна жовта — годування (куди виходить харчуватись, частіше зранку, ввечері й уночі). Що яскравіший значок, то вища ймовірність; торкніться, щоб побачити відсоток. При віддаленні карти лишаються тільки найімовірніші місця, при наближенні з'являються всі.</p></details>`);
  const apply = () => {
    const pts = runFish(); saveS();
    $('#fKeys').querySelectorAll('[data-fish]').forEach(b => b.setAttribute('aria-pressed', String(fs.keys.includes(b.dataset.fish))));
    $('#fMode').querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-pressed', String(fs.mode === b.dataset.m)));
    if (!fs.keys.length) { $('#fishRes').innerHTML = ''; return; }
    const rows = fs.keys.map(k => { const F = FISH[k], r = pts.filter(p => p.key === k), rs = r.filter(p => p.mode === 'rest').length, fd = r.filter(p => p.mode === 'feed').length; return `<div class="it"><b class="pct" style="--c:${F.c}">${F.s}</b><span><b>${esc(F.n)}</b>: ${fs.mode !== 'feed' ? `стоянок ${rs}` : ''}${fs.mode === 'both' ? ', ' : ''}${fs.mode !== 'rest' ? `годування ${fd}` : ''}<br><span class="note">${fs.mode !== 'feed' ? 'Стоїть ' + esc(F.rest.tip) + '. ' : ''}${fs.mode !== 'rest' ? 'Годується ' + esc(F.feed.tip) + '.' : ''}</span></span></div>`; }).join('');
    $('#fishRes').innerHTML = `<p><b>${fishAll ? 'Усі водойми' : esc((fishWater || {}).n || '')}</b>: показано ${pts.length} місць.</p><div class="list">${rows}</div>`;
  };
  function drawKeys() {
    const wf = waterFish(fishWater);
    $('#fHere').innerHTML = `<b>Тут ловиться:</b> ${wf.keys.map(k => FISH[k].n.toLowerCase()).join(', ')}.<br>${esc(wf.src)}`;
    $('#fKeys').innerHTML = `<button class="chip b" data-all="1">Уся риба</button>` + Object.keys(FISH).map(k => { const f = FISH[k], here = wf.keys.includes(k); return `<button class="chip b" data-fish="${k}" aria-pressed="${fs.keys.includes(k)}"><i style="background:${f.c}"></i>${f.n}${here ? '' : ' <span class="note">(не підтверджено тут)</span>'}</button>`; }).join('');
    $('#fKeys').querySelectorAll('[data-fish]').forEach(b => b.onclick = () => {
      const k = b.dataset.fish;
      // перше натискання після відкриття панелі — лише ця риба; наступні — додають або прибирають
      fs.keys = firstTap ? [k] : fs.keys.includes(k) ? fs.keys.filter(x => x !== k) : [...fs.keys, k]; firstTap = false;
      drawKeys(); apply();
    });
    $('#fKeys').querySelector('[data-all]').onclick = () => { fs.keys = [...wf.keys]; firstTap = true; drawKeys(); apply(); };
  }
  drawKeys();
  const drawWx = () => {
    const el = $('#fWx'); if (!el) return; const wx = WX;
    if (!wx) { el.innerHTML = navigator.onLine && !WX_ERR ? 'Завантажую погоду…' : 'Погода зараз недоступна. ' + esc(COLOR_RULE); return; }
    const wf = waterFish(fishWater), dir = ['Пн', 'ПнСх', 'Сх', 'ПдСх', 'Пд', 'ПдЗх', 'Зх', 'ПнЗх'][Math.round(wx.wdir / 45) % 8];
    el.innerHTML = `<h3 style="margin:8px 0 4px">Клювання сьогодні</h3>Повітря ${fmt(wx.t, 0)} °C · вода орієнтовно ${fmt(wx.water, 0)} °C · тиск ${fmt(wx.p * 0.75006, 0)} мм (${wx.dp >= 0 ? '+' : ''}${fmt(wx.dp * 0.75006, 1)} за добу) · вітер ${dir} ${fmt(wx.wind, 0)} м/с · хмарність ${fmt(wx.cloud, 0)}%<br>` +
      wf.keys.map(k => { const b = bite(k, wx); return b ? `<span style="white-space:nowrap"><b>${esc(FISH[k].n.split(' (')[0])}</b>: <b style="color:${b.c}">${b.lvl}</b></span>` : ''; }).join(' · ') +
      `<br>${esc(colorTip(wx))} <a href="${COLOR_SRC[1]}" target="_blank" rel="noopener">${esc(COLOR_SRC[0])}</a><br><span>Оцінка за правилами з відкритих джерел; температура води — орієнтовна (середня температура повітря за тиждень). Погода: Open-Meteo, оновлено ${new Date(wx.at).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}.</span>`;
  };
  loadWx(fishWater).then(drawWx); drawWx();
  $('#fAll').onclick = () => { fishAll = !fishAll; $('#fAll').textContent = fishAll ? '✓ Усі водойми одразу' : 'Шукати в усіх водоймах одразу'; if (fishAll) { fs.keys = Object.keys(FISH); map.fitBounds(L.latLngBounds(AREAS.map(a => a.LL)).pad(0.05)); } else pickAll(); drawKeys(); apply(); };
  $('#fMode').querySelectorAll('[data-m]').forEach(b => b.onclick = () => { fs.mode = b.dataset.m; apply(); });
  $('#fClear').onclick = () => { fs.keys = []; apply(); };
  wp.bind(); apply();
};

/* ---------- маршрут до точки ---------- */
const fmtDist = m => m < 1000 ? Math.round(m / 10) * 10 + ' м' : fmt(m / 1000, 2) + ' км';
const RUMB = ['Пн', 'ПнСх', 'Сх', 'ПдСх', 'Пд', 'ПдЗх', 'Зх', 'ПнЗх'];
function brg(a, b) { const f1 = a.lat * Math.PI / 180, f2 = b.lat * Math.PI / 180, dl = (b.lng - a.lng) * Math.PI / 180; const y = Math.sin(dl) * Math.cos(f2), x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl); return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; }
let NAV = null;
const navLayer = L.layerGroup().addTo(map);
// пошук шляху водою (A*) по растру дна з кроком 50 м
function waterRoute(a, from, to) {
  const k = 2, W = Math.ceil(a.W / k), H = Math.ceil(a.H / k), lvl = a.level;
  if (!a.wgrid || a.wgridLvl !== lvl) {
    const g = new Uint8Array(W * H);
    for (let y = 0; y < a.H; y++) for (let x = 0; x < a.W; x++) { const i = y * a.W + x, b = a.dno[i]; if (b < Math.max(lvl, a.wn[i]) - 0.3) g[((y / k) | 0) * W + ((x / k) | 0)]++; }
    for (let i = 0; i < g.length; i++) g[i] = g[i] >= 2 ? 1 : 0;
    a.wgrid = g; a.wgridLvl = lvl;
  }
  const g = a.wgrid, cell = p => { const [x, y] = a.toPx(p.lat, p.lng); return [Math.min(W - 1, Math.max(0, (x / k) | 0)), Math.min(H - 1, Math.max(0, (y / k) | 0))]; };
  const snap = ([x, y]) => { if (g[y * W + x]) return [x, y]; for (let r = 1; r < 60; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H && g[Y * W + X]) return [X, Y]; } return null; };
  const s = snap(cell(from)), t = snap(cell(to)); if (!s || !t) return null;
  const N = W * H, gs = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const heap = [], push = (f, i) => { heap.push([f, i]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
  const si = s[1] * W + s[0], ti = t[1] * W + t[0], hx = (x, y) => { const dx = Math.abs(x - t[0]), dy = Math.abs(y - t[1]); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  gs[si] = 0; push(hx(s[0], s[1]), si); let it = 0;
  while (heap.length && it++ < 2e6) {
    const [, i] = pop(); if (closed[i]) continue; closed[i] = 1; if (i === ti) break;
    const x = i % W, y = (i / W) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const j = Y * W + X; if (!g[j] || closed[j]) continue;
      const ng = gs[i] + (dx && dy ? 1.414 : 1); if (ng < gs[j]) { gs[j] = ng; came[j] = i; push(ng + hx(X, Y), j); }
    }
  }
  if (came[ti] < 0 && ti !== si) return null;
  let path = []; for (let i = ti; i >= 0; i = came[i]) { path.push([i % W, (i / W) | 0]); if (i === si) break; }
  path.reverse();
  // спрощення: прямі відрізки там, де весь шлях іде водою
  const los = (p, q) => { let [x0, y0] = p; const [x1, y1] = q, dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy; for (;;) { if (!g[y0 * W + x0]) return false; if (x0 === x1 && y0 === y1) return true; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } } };
  const simp = [path[0]]; let i = 0;
  while (i < path.length - 1) { let j = path.length - 1; while (j > i + 1 && !los(path[i], path[j])) j--; simp.push(path[j]); i = j; }
  const toLL = ([x, y]) => { const lon = a.bounds.w + (x * k + k / 2) / a.W * (a.bounds.e - a.bounds.w); const mY = a.mN - (y * k + k / 2) / a.H * (a.mN - a.mS); return L.latLng(Math.atan(Math.sinh(mY)) * 180 / Math.PI, lon); };
  const pts = simp.map(toLL); pts[0] = from; pts[pts.length - 1] = to; return pts;
}
function routeLen(pts) { let s = 0; for (let i = 1; i < pts.length; i++) s += map.distance(pts[i - 1], pts[i]); return s; }
function computeRoute() {
  if (!NAV) return;
  const from = lastPos || map.getCenter(), to = NAV.to;
  const a1 = areaAt(from.lat, from.lng), a2 = areaAt(to.lat, to.lng);
  let pts = null;
  if (a1 && a1 === a2 && a1.kind === 'raster') { try { pts = waterRoute(a1, from, to); } catch {} }
  NAV.water = !!pts; NAV.route = pts || [from, to]; NAV.from = from; NAV.at = Date.now();
  drawNav();
}
function navTo(ll, name) {
  NAV = { to: L.latLng(ll), name: name || 'Точка' };
  if (!lastPos) { startGps(false); toast('Маршрут від центру карти. Увімкніть GPS, щоб вести від вас.', 4000); }
  computeRoute();
  map.fitBounds(L.latLngBounds(NAV.route).pad(0.2), { maxZoom: 16 });
}
function drawNav() {
  navLayer.clearLayers(); const p = $('#nav');
  if (!NAV) { p.classList.add('hide'); return; }
  L.polyline(NAV.route, { color: '#fff', weight: 7, opacity: 0.9, interactive: false }).addTo(navLayer);
  L.polyline(NAV.route, { color: '#d6127e', weight: 4, dashArray: '10 8', interactive: false }).addTo(navLayer);
  L.marker(NAV.to, { icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: '<div class="navt"></div>' }), interactive: false }).addTo(navLayer);
  updateNav();
}
function updateNav() {
  if (!NAV) return;
  const from = lastPos || map.getCenter(), R = NAV.route;
  // найближча точка маршруту; наступна ціль — перша вершина далі ніж 30 м
  let best = 0, bd = Infinity; for (let i = 0; i < R.length; i++) { const d = map.distance(from, R[i]); if (d < bd) { bd = d; best = i; } }
  let nxt = Math.min(R.length - 1, best + (bd < 40 ? 1 : 0)); if (map.distance(from, R[nxt]) < 30 && nxt < R.length - 1) nxt++;
  const remain = map.distance(from, R[nxt]) + routeLen(R.slice(nxt)), direct = map.distance(from, NAV.to);
  if (lastPos && direct < 25) { toast('Ви на місці: ' + NAV.name, 4000); NAV = null; drawNav(); return; }
  const b = brg(from, R[nxt]);
  $('#navArrow').style.transform = `rotate(${b - map.getBearing()}deg)`;
  $('#navDist').textContent = fmtDist(remain);
  let turn = '';
  if (lastPos && Number.isFinite(lastCourse)) { let dlt = ((b - lastCourse + 540) % 360) - 180; turn = Math.abs(dlt) < 15 ? ' · прямо' : (dlt > 0 ? ' · праворуч ' : ' · ліворуч ') + Math.round(Math.abs(dlt)) + '°'; }
  $('#navSub').textContent = `${Math.round(b)}° ${RUMB[Math.round(b / 45) % 8]}${turn} · ${NAV.water ? 'водою' : 'по прямій'} · до «${NAV.name}»`;
  $('#nav').classList.remove('hide');
  if (lastPos && bd > 120 && Date.now() - NAV.at > 8000) computeRoute();
}
let lastCourse = NaN;
map.on('rotate move', () => { if (NAV) updateNav(); });


/* ---------- лінійка: виміряти яму, бровку, відстань ---------- */
let RUL = null;
const rulLayer = L.layerGroup().addTo(map);
// у режимі лінійки точка «прилипає» до значка поруч (риба, мітка, яма), щоб міряти до нього точно
function rulerSnap(ll) {
  const p = map.latLngToContainerPoint(ll); let best = null, bd = 24;
  map.eachLayer(l => {
    if (!l.getLatLng || l.options?.interactive === false || rulLayer.hasLayer(l) || l instanceof L.Popup || l instanceof L.Tooltip) return;
    const q = map.latLngToContainerPoint(l.getLatLng()), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = l.getLatLng(); }
  });
  return best ? L.latLng(best.lat, best.lng) : ll;
}
map.on('popupopen', () => { if (RUL) map.closePopup(); });
function rulerOn(on) {
  RUL = on ? [] : null; rulLayer.clearLayers(); map.getContainer().classList.toggle('ruler-mode', !!on);
  $('#bRuler').setAttribute('aria-pressed', String(!!on)); $('#ruler').classList.toggle('hide', !on);
  if (on) { closeSheet(); map.closePopup(); drawRuler(); toast('Торкайтесь карти: кожне торкання — нова точка'); }
}
function drawRuler() {
  rulLayer.clearLayers(); if (!RUL) return;
  if (RUL.length > 1) { L.polyline(RUL, { color: '#fff', weight: 6, opacity: 0.9, interactive: false }).addTo(rulLayer); L.polyline(RUL, { color: '#111', weight: 3, dashArray: '8 6', interactive: false }).addTo(rulLayer); }
  let tot = 0;
  RUL.forEach((p, i) => {
    if (i) tot += map.distance(RUL[i - 1], p);
    const r = depthAt(p.lat, p.lng);
    L.marker(p, { interactive: false, icon: L.divIcon({ className: '', iconSize: null, html: `<div class="rpt">${i ? fmtDist(tot) : 'старт'}${r && r.d > 0.3 ? ' · ' + fmt(r.d) + ' м' : ''}</div>` }) }).addTo(rulLayer);
  });
  // профіль глибини вздовж лінії
  const prof = [];
  for (let i = 1; i < RUL.length; i++) { const a = RUL[i - 1], b = RUL[i], L0 = map.distance(a, b), n = Math.max(2, Math.ceil(L0 / 10)); for (let k = 0; k <= n; k++) { const t = k / n, r = depthAt(a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t); prof.push(r && Number.isFinite(r.d) ? Math.max(0, r.d) : 0); } }
  $('#rTot').textContent = RUL.length > 1 ? fmtDist(tot) : 'Торкніться карти';
  const seg = RUL.length > 1 ? map.distance(RUL[RUL.length - 2], RUL[RUL.length - 1]) : 0;
  const dmax = prof.length ? Math.max(...prof) : 0, dmin = prof.length ? Math.min(...prof) : 0;
  $('#rSub').textContent = RUL.length > 1 ? `останній відрізок ${fmtDist(seg)} · глибина від ${fmt(dmin)} до ${fmt(dmax)} м (перепад ${fmt(dmax - dmin)} м)` : 'поставте першу точку на краю ями';
  const svg = $('#rProf');
  if (prof.length > 2 && dmax > 0) {
    const W = 300, H = 60, pts = prof.map((d, i) => `${(i / (prof.length - 1) * W).toFixed(1)},${(4 + d / dmax * (H - 8)).toFixed(1)}`).join(' ');
    svg.innerHTML = `<polygon points="0,0 ${pts} ${W},0" fill="#bfe3ee"/><polyline points="${pts}" fill="none" stroke="#0b3d5c" stroke-width="2"/><text x="4" y="${H - 4}" font-size="10" fill="#0b3d5c">${fmt(dmax)} м</text>`;
    svg.classList.remove('hide');
  } else svg.classList.add('hide');
}

/* ---------- запуск ---------- */
(async () => {
  await unlock();
  try { const s = await db.get('settings'); if (s) { Object.assign(S, s); S.show = { ...DEF_SHOW(), ...(s.show || {}) }; if (!('legend' in (s.show || {}))) S.show.legend = false; S.show.marks = { ...ALLMT(), ...(S.show.marks || {}) }; if (s.base === undefined) S.base = 'sat'; if (!s.palV) { S.pal = 'chart'; S.palV = 2; } } } catch {}
  if (S.level && !S.levels.dnister) S.levels.dnister = S.level;
  try {
    const cfg = await getJSON('data/areas.json');
    window.__goto = cfg.goto || [];
    AREAS = cfg.areas.map(c => new Area(c));
    $('#loadTxt').textContent = 'Завантажую карти водойм…';
    await Promise.all(AREAS.map(a => a.load()));
  } catch (e) { $('#loadTxt').textContent = 'Не вдалося завантажити дані. Відкрийте застосунок один раз з інтернетом.'; console.error(e); return; }
  const all = AREAS.reduce((b, a) => b.extend(a.LL), L.latLngBounds(AREAS[0].LL.getSouthWest(), AREAS[0].LL.getNorthEast()));
  if (S.view) map.setView(S.view.c, S.view.z); else map.fitBounds(AREAS[0].LL);
  map.on('moveend', () => { S.view = { c: [map.getCenter().lat, map.getCenter().lng], z: map.getZoom() }; clearTimeout(saveS.t); saveS.t = setTimeout(saveS, 800); });
  map.setMaxBounds(all.pad(0.6));
  try { applyBase(); applyWater(); } catch (e) { console.error(e); }
  await regLoad(); await reloadMarks();
  await Promise.all([loadRoads(), loadPlaces(), loadSpots(), loadHab()]);
  if (REG.url) setTimeout(() => regSync(), 3000);
  $('#navStop').onclick = () => { NAV = null; drawNav(); };
  $('#bRuler').onclick = () => rulerOn(!RUL);
  $('#rUndo').onclick = () => { if (RUL?.length) { RUL.pop(); drawRuler(); } };
  $('#rClose').onclick = () => rulerOn(false);
  $('#navFit').onclick = () => { if (NAV) map.fitBounds(L.latLngBounds([...NAV.route, lastPos || map.getCenter()]).pad(0.2), { maxZoom: 16 }); };
  $('#load').remove();
  startGps(false);
  setTimeout(() => cacheSat(15), 4000);
  try { if (S.fish?.keys?.length) runFish(); } catch {}
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { toast('Оновлюю карту до нової версії…'); setTimeout(() => location.reload(), 800); } });
    navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
  }
  try { await navigator.storage?.persist?.(); } catch {}
})();
window.__app = { depthAt, S, map, get AREAS() { return AREAS; }, fishAllTest() { fishAll = true; FS().keys = Object.keys(FISH); FS().mode = 'both'; const r = runFish(); fishAll = false; const c = {}; for (const p of r) c[p.key] = (c[p.key] || 0) + 1; return { n: r.length, c }; }, fishTest(id) { fishAll = false; fishWater = WATERS().find(w => w.id === id); const fs = FS(); fs.keys = [...waterFish(fishWater).keys]; fs.mode = 'both'; const r = runFish(); const c = {}; for (const p of r) c[p.key + '.' + p.mode] = (c[p.key + '.' + p.mode] || 0) + 1; return { n: fishWater.n, known: waterFish(fishWater).known, c }; } };
}
