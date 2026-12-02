'use strict';
/* Calicatas en terreno: app de descripción de calicatas que funciona sin conexión. */
(() => {
const OPT = {
  textura:['Arenosa','Arenosa franca','Franco arenosa','Franca','Franco limosa','Limosa','Franco arcillo arenosa','Franco arcillosa','Franco arcillo limosa','Arcillo arenosa','Arcillo limosa','Arcillosa'],
  estTipo:['Granular','Bloques angulares','Bloques subangulares','Laminar','Prismática','Columnar','Masiva','Grano simple'],
  estGrado:['Débil','Moderada','Fuerte'],
  consis:['Suelta','Muy friable','Friable','Firme','Muy firme','Extremadamente firme'],
  raicesC:['Sin raíces','Pocas','Comunes','Abundantes'],
  raicesT:['Muy finas','Finas','Medias','Gruesas'],
  pedTipo:['Sin piedras','Gravas','Guijarros','Bolones','Gravas y bolones'],
  compac:['Baja','Media','Alta'],
  redox:['Sin rasgos','Moteados escasos','Moteados comunes','Moteados abundantes','Colores gleyzados'],
  humedad:['Seco','Húmedo','Mojado','Saturado'],
  limite:['Abrupto','Claro','Gradual','Difuso'],
  origen:['Aluvial','Coluvial','Volcánico','Residual'],
  drenaje:['Excesivo','Bueno','Moderado','Imperfecto','Pobre'],
  pendiente:['Plano','Suave','Moderada','Fuerte']
};
const COLORS = {'Negro':'#2a221c','Pardo muy oscuro':'#3d2a1d','Pardo oscuro':'#54392a','Pardo':'#76553a','Pardo amarillento':'#9a7442','Pardo grisáceo':'#7d6f5e','Pardo rojizo':'#8a4a30','Gris':'#8f8c86','Gris oliva':'#7c7a5e'};
const ESTADOS = ['Pendiente','En curso','Descrita'];
const SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const VERSION = '1.1';

/* ---------- almacenamiento (IndexedDB) ---------- */
const idb = new Promise((res, rej) => {
  const r = indexedDB.open('calicatas', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('fotos'); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async (store, mode, fn) => { const db = await idb; return new Promise((res, rej) => {
  const t = db.transaction(store, mode), r = fn(t.objectStore(store));
  t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
const fotoKey = (sid, n) => sid + '|' + n;
const putFoto = (sid, n, data) => tx('fotos', 'readwrite', s => data ? s.put(data, fotoKey(sid, n)) : s.delete(fotoKey(sid, n)));
async function loadFotos(sid) {
  const range = IDBKeyRange.bound(sid + '|', sid + '|￿');
  const keys = await tx('fotos', 'readonly', s => s.getAllKeys(range));
  const vals = await tx('fotos', 'readonly', s => s.getAll(range));
  const m = {}; keys.forEach((k, i) => { m[k.slice(sid.length + 1)] = vals[i]; }); return m;
}
let DB = { cur: null, studies: {} }, S = null, GEO = null, PH = {};
let saveT;
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => tx('kv', 'readwrite', s => s.put(DB, 'db')).catch(e => toast('No se pudo guardar: ' + e.message, true)), 250); };
async function use(id) {
  if (!DB.studies[id]) id = Object.keys(DB.studies)[0] || null;
  DB.cur = id; S = id ? DB.studies[id] : null; GEO = S ? S.geo : null;
  PH = id ? await loadFotos(id) : {};
}

/* ---------- utilidades ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = id => document.getElementById(id);
const today = () => new Date().toISOString().slice(0, 10);
const pit = n => S.pits[n] || (S.pits[n] = {estado:0,fecha:'',prof:'',napa:'No',napaProf:'',origen:'',drenaje:'',pendiente:'',uso:'',sector:'',obs:'',foto:0,gps:null,hz:[],mod:0});
const st = n => S && S.pits[n] ? S.pits[n].estado || 0 : 0;
const touch = p => { p.mod = Date.now(); if (!p.estado) p.estado = 1; save(); };
const sel = (id, opts, v) => `<select id="${id}"><option value=""></option>${opts.map(o => `<option${o == v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
const descr = h => [h.color && (h.color + (h.munsell ? ` (${h.munsell})` : '')), h.textura && h.textura.toLowerCase(),
  h.estTipo && ('estructura ' + h.estTipo.toLowerCase() + (h.estGrado ? ' ' + h.estGrado.toLowerCase() : '')),
  h.consis && ('consistencia ' + h.consis.toLowerCase()),
  h.raicesC && (h.raicesC == 'Sin raíces' ? 'sin raíces' : 'raíces ' + (h.raicesT ? h.raicesT.toLowerCase() + ' ' : '') + h.raicesC.toLowerCase()),
  h.pedTipo && h.pedTipo != 'Sin piedras' && `${h.pedreg || 0} % de ${h.pedTipo.toLowerCase()}`,
  h.compac && ('compactación ' + h.compac.toLowerCase()), h.redox && h.redox != 'Sin rasgos' && h.redox.toLowerCase(), h.otras].filter(Boolean).join(', ');
const capital = s => s ? s[0].toUpperCase() + s.slice(1) + '.' : '';
const coordOf = n => { const p = S.pits[n]; if (p && p.gps) return [p.gps[0], p.gps[1]]; const g = GEO.pts.find(x => x[0] == n); return g ? [g[2], g[1]] : null; };
function dist(a, b) { const R = 6371000, r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }
function bearing(a, b) { const r = Math.PI / 180, y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r),
  x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r);
  return ['norte','noreste','este','sureste','sur','suroeste','oeste','noroeste'][Math.round(((Math.atan2(y, x) / r + 360) % 360) / 45) % 8]; }
function toast(t, err) { const m = $('msg'); if (m) { m.textContent = t; m.className = 'msg' + (err ? ' err' : ''); } else if (err) console.error(t); }
function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }
const safeName = s => (s || 'estudio').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').slice(0, 40);

/* ---------- GPS ---------- */
let ME = null, meMarker = null, watchId = null;
function startGps() {
  if (watchId != null || !navigator.geolocation) return;
  watchId = navigator.geolocation.watchPosition(p => {
    ME = [p.coords.latitude, p.coords.longitude, p.coords.accuracy];
    if (MAP) { if (!meMarker) meMarker = L.marker(ME, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [16, 16] }), interactive: false }).addTo(MAP); else meMarker.setLatLng(ME); }
    const g = $('gpsinfo'); if (g && curPit != null) g.innerHTML = gpsText(curPit);
  }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
}
function gpsText(n) {
  if (!ME) return 'Buscando tu posición GPS…';
  const c = coordOf(n); if (!c) return '';
  const d = dist(ME, c);
  return d < 15 ? `<b>Estás en la calicata.</b> Precisión del GPS: ±${Math.round(ME[2])} m.` : `La calicata está a <b>${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'}</b> hacia el ${bearing(ME, c)}. Precisión: ±${Math.round(ME[2])} m.`;
}

/* ---------- KML / KMZ ---------- */
async function kmzText(u) {
  const dv = new DataView(u.buffer); let e = u.length - 22; while (e >= 0 && dv.getUint32(e, true) != 0x06054b50) e--;
  if (e < 0) throw new Error('El KMZ está dañado.');
  let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true);
  for (let i = 0; i < n; i++) {
    const meth = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), fl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u.subarray(p + 46, p + 46 + fl)); p += 46 + fl + xl + cl;
    if (!/\.kml$/i.test(name)) continue;
    const s = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), data = u.subarray(s, s + csz);
    if (meth == 0) return new TextDecoder().decode(data);
    if (meth != 8 || !window.DecompressionStream) throw new Error('Este navegador no puede abrir el KMZ. Prueba con el archivo KML.');
    return await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }
  throw new Error('El KMZ no contiene un archivo KML.');
}
const tag = (el, n) => el.getElementsByTagName(n);
const coords = s => s.trim().split(/\s+/).map(c => c.split(',').slice(0, 2).map(Number)).filter(c => c.length == 2 && c.every(isFinite));
async function importKml(f) {
  const txt = /\.kmz$/i.test(f.name) ? await kmzText(new Uint8Array(await f.arrayBuffer())) : await f.text();
  const d = new DOMParser().parseFromString(txt, 'application/xml');
  if (tag(d, 'parsererror').length) throw new Error('El archivo no es un KML válido.');
  const pts = [], polys = [], seen = {};
  [...tag(d, 'Placemark')].forEach(pm => {
    const nmEl = [...pm.children].find(c => c.localName == 'name'); let nm = (nmEl ? nmEl.textContent : '').trim() || String(pts.length + 1);
    if (seen[nm]) nm = nm + '-' + (++seen[nm]); else seen[nm] = 1;
    const pt = tag(pm, 'Point')[0];
    if (pt && tag(pt, 'coordinates')[0]) { const c = coords(tag(pt, 'coordinates')[0].textContent)[0]; if (c) pts.push([nm, +c[0].toFixed(6), +c[1].toFixed(6)]); }
    [...tag(pm, 'Polygon')].forEach(pg => { const ob = tag(pg, 'outerBoundaryIs')[0] || pg, ce = tag(ob, 'coordinates')[0]; if (ce) polys.push(coords(ce.textContent)); });
  });
  if (!pts.length) throw new Error('El archivo no tiene puntos. Cada calicata debe ser un punto (marcador).');
  const poly = (polys.sort((a, b) => b.length - a.length)[0] || []).map(c => [+c[0].toFixed(6), +c[1].toFixed(6)]);
  const docEl = tag(d, 'Document')[0], docName = docEl && [...docEl.children].find(c => c.localName == 'name');
  const name = ((docName && docName.textContent) || f.name).replace(/\.km[lz]$/i, '').trim();
  const id = 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  DB.studies[id] = { estudio: { cliente:'', rut:'', proyecto:name, predio:'', comuna:'', cot:'', fecha:today(), autor:'', equipo:'', obj:'' }, pits: {}, geo: { poly, pts }, tiles: null };
  await use(id); save(); return pts.length;
}

/* ---------- mapa (Leaflet) ---------- */
let MAP = null;
function killMap() { if (MAP) { MAP.remove(); MAP = null; meMarker = null; } }
function buildMap(el, hl) {
  killMap();
  const sat = L.tileLayer(SAT, { maxNativeZoom: 18, maxZoom: 21, attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics' });
  const osm = L.tileLayer(OSM, { maxNativeZoom: 19, maxZoom: 21, attribution: '© OpenStreetMap' });
  MAP = L.map(el, { layers: [sat], zoomControl: true, attributionControl: true });
  L.control.layers({ 'Satélite': sat, 'Calles': osm, 'Sin fondo': L.layerGroup() }, null, { position: 'topright' }).addTo(MAP);
  const all = [];
  if (GEO.poly.length) { const pl = L.polygon(GEO.poly.map(c => [c[1], c[0]]), { color: '#ffeb3b', weight: 3, fill: false, dashArray: '8 6', interactive: false }).addTo(MAP); all.push(...pl.getLatLngs()[0]); }
  GEO.pts.forEach(([n]) => {
    const c = coordOf(n); all.push(L.latLng(c));
    const big = String(n).length > 3, sz = big ? 34 : 26;
    L.marker(c, { icon: L.divIcon({ className: '', html: `<div class="pin s${st(n)}${n == hl ? ' sel' : ''}" style="width:${sz}px;height:${sz}px">${esc(String(n).slice(0, 5))}</div>`, iconSize: [sz, sz] }) })
      .on('click', () => go('pit', n)).addTo(MAP);
  });
  if (hl != null) MAP.setView(coordOf(hl), 18); else MAP.fitBounds(L.latLngBounds(all).pad(0.08));
  const Loc = L.Control.extend({ onAdd() { const b = L.DomUtil.create('button'); b.textContent = 'Mi ubicación';
    b.style.cssText = 'background:#fff;color:#2b1d14;border:0;border-radius:8px;padding:8px 10px;font:600 13px system-ui;box-shadow:0 1px 4px rgba(0,0,0,.4);cursor:pointer';
    L.DomEvent.on(b, 'click', e => { L.DomEvent.stop(e); startGps(); if (ME) MAP.setView([ME[0], ME[1]], Math.max(MAP.getZoom(), 17)); else toast('Buscando GPS… vuelve a tocar en unos segundos.'); }); return b; } });
  new Loc({ position: 'bottomleft' }).addTo(MAP);
  if (ME) meMarker = L.marker(ME, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [16, 16] }), interactive: false }).addTo(MAP);
  startGps();
}

/* ---------- descarga del mapa satelital para usar sin señal ---------- */
const lon2x = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
const lat2y = (lat, z) => Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z);
function tileList() {
  const xs = [...GEO.poly.map(c => c[0]), ...GEO.pts.map(p => p[1])], ys = [...GEO.poly.map(c => c[1]), ...GEO.pts.map(p => p[2])];
  let w = Math.min(...xs), e = Math.max(...xs), s = Math.min(...ys), n = Math.max(...ys);
  const mx = Math.max((e - w) * 0.15, 0.002), my = Math.max((n - s) * 0.15, 0.002); w -= mx; e += mx; s -= my; n += my;
  const out = [];
  for (let z = 12; z <= 18; z++) for (let x = lon2x(w, z); x <= lon2x(e, z); x++) for (let y = lat2y(n, z); y <= lat2y(s, z); y++)
    out.push(SAT.replace('{z}', z).replace('{y}', y).replace('{x}', x));
  return out;
}
async function downloadTiles() {
  if (!('caches' in window)) throw new Error('Este navegador no permite guardar el mapa.');
  const list = tileList(); if (list.length > 6000) throw new Error('El área es demasiado grande para descargarla completa.');
  const cache = await caches.open('tiles'); let done = 0, fail = 0, i = 0;
  const bar = $('tbar'), txt = $('ttxt');
  async function worker() { while (i < list.length) { const u = list[i++];
    try { if (!(await cache.match(u))) { const r = await fetch(u, { mode: 'no-cors' }); await cache.put(u, r); } } catch (e) { fail++; }
    done++; if (bar) bar.style.width = (done / list.length * 100) + '%'; if (txt) txt.textContent = `Descargando ${done} de ${list.length} imágenes…`; } }
  await Promise.all(Array.from({ length: 6 }, worker));
  S.tiles = { fecha: today(), n: list.length - fail }; save();
  return fail;
}

/* ---------- perfil dibujado ---------- */
function profSvg(p) {
  const H = 300, max = Math.max(+p.prof || 0, ...p.hz.map(h => +h.inf || 0), 50), sc = (H - 10) / max; let g = '';
  p.hz.forEach(h => {
    const y = 5 + h.sup * sc, hh = Math.max((h.inf - h.sup) * sc, 2), col = COLORS[h.color] || '#9b8a78';
    g += `<rect x="34" y="${y}" width="86" height="${hh}" fill="${col}"/>`;
    if (h.pedTipo && h.pedTipo != 'Sin piedras') { const cnt = Math.min(40, Math.round((h.pedreg || 5) / 3) + 2); let s = (h.sup + 7) * 9973;
      for (let i = 0; i < cnt; i++) { s = s * 16807 % 2147483647; const cx = 38 + (s % 78); s = s * 16807 % 2147483647; const cy = y + 3 + (s % Math.max(hh - 6, 1)), b = /bol/i.test(h.pedTipo) && i % 3 == 0;
        g += `<ellipse cx="${cx}" cy="${cy}" rx="${b ? 5 : 2.5}" ry="${b ? 3.5 : 2}" fill="#c9bfb2" opacity=".75"/>`; } }
    if (/Moteados|gley/.test(h.redox || '')) { let s = (h.sup + 3) * 7919;
      for (let i = 0; i < 14; i++) { s = s * 16807 % 2147483647; const cx = 38 + (s % 78); s = s * 16807 % 2147483647; g += `<circle cx="${cx}" cy="${y + 3 + (s % Math.max(hh - 6, 1))}" r="2.2" fill="#d2782e" opacity=".8"/>`; } }
    if (hh > 16) g += `<text x="77" y="${y + hh / 2 + 5}" text-anchor="middle" font-size="13" font-weight="800" fill="#fff" style="paint-order:stroke;stroke:rgba(0,0,0,.35);stroke-width:3px">${esc(h.des)}</text>`;
    g += `<line x1="34" x2="120" y1="${y}" y2="${y}" stroke="rgba(0,0,0,.25)"/>`;
  });
  for (let d = 0; d <= max; d += 20) g += `<text x="28" y="${5 + d * sc + 4}" text-anchor="end" font-size="11" fill="currentColor" opacity=".7">${d}</text><line x1="30" x2="34" y1="${5 + d * sc}" y2="${5 + d * sc}" stroke="currentColor" opacity=".7"/>`;
  if (p.napa == 'Sí' && p.napaProf) { const y = 5 + p.napaProf * sc; g += `<line x1="34" x2="120" y1="${y}" y2="${y}" stroke="#2b7bd9" stroke-width="2.5" stroke-dasharray="5 3"/><text x="118" y="${y - 4}" text-anchor="end" font-size="11" font-weight="700" fill="#fff" style="paint-order:stroke;stroke:#2b7bd9;stroke-width:3px">napa</text>`; }
  if (!p.hz.length) g += `<text x="77" y="150" text-anchor="middle" font-size="13" fill="currentColor" opacity=".6">Sin horizontes</text>`;
  return `<svg viewBox="0 0 120 ${H}" role="img" aria-label="Perfil de suelo dibujado a escala">${g}</svg>`;
}
/* mapa simple (sin internet) para la vista del informe */
function mapSvg(W, H) {
  const xs = [...GEO.poly.map(p => p[0]), ...GEO.pts.map(p => p[1])], ys = [...GEO.poly.map(p => p[1]), ...GEO.pts.map(p => p[2])];
  const b = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  if (b.x1 - b.x0 < 1e-4) { b.x0 -= 5e-4; b.x1 += 5e-4; } if (b.y1 - b.y0 < 1e-4) { b.y0 -= 5e-4; b.y1 += 5e-4; }
  const k = Math.cos(b.y0 * Math.PI / 180), m = 20, s = Math.min((W - 2 * m) / ((b.x1 - b.x0) * k), (H - 2 * m) / (b.y1 - b.y0));
  const ox = (W - (b.x1 - b.x0) * k * s) / 2, oy = (H - (b.y1 - b.y0) * s) / 2, P = (x, y) => [ox + (x - b.x0) * k * s, oy + (b.y1 - y) * s];
  const poly = GEO.poly.map(p => P(p[0], p[1]).map(v => v.toFixed(1)).join(',')).join(' ');
  const fill = ['#fff', '#d98b1b', '#2f7d4f'];
  return `${poly ? `<polygon points="${poly}" fill="#e3eedc" stroke="#2f7d4f" stroke-width="2" stroke-dasharray="6 4"/>` : ''}` +
    GEO.pts.map(([n, x, y]) => { const [a, c] = P(x, y), e = st(n); return `<circle cx="${a.toFixed(1)}" cy="${c.toFixed(1)}" r="8" fill="${fill[e]}" stroke="#7a4a26" stroke-width="1.5"/><text x="${a.toFixed(1)}" y="${(c + 3).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="700" fill="${e ? '#fff' : '#2b1d14'}">${esc(String(n).slice(0, 4))}</text>`; }).join('');
}

/* ---------- vistas ---------- */
const V = $('view'), T = $('top');
let cur = 'mapa', curPit = null;
function noStudy() {
  T.innerHTML = `<h1>Calicatas en terreno<small>Sin estudios todavía</small></h1>`;
  V.innerHTML = `<div class="empty"><p style="font-size:18px;color:var(--ink);font-weight:700">Carga el KML o KMZ de tu primer estudio</p><p>Cada punto del archivo será una calicata y el polígono será el deslinde.</p><button class="btn" id="go-est">Ir a Estudio</button></div>`;
  V.onclick = e => { if (e.target.id == 'go-est') go('estudio'); };
}
function vMapa() {
  if (!S) return noStudy();
  const n = GEO.pts.length, d = GEO.pts.filter(p => st(p[0]) == 2).length, c = GEO.pts.filter(p => st(p[0]) == 1).length;
  T.innerHTML = `<h1>${esc(S.estudio.proyecto || 'Estudio')}<small>${n} calicatas · toca una para describirla</small></h1>`;
  V.innerHTML = `<div class="pad"><div id="map"></div><p class="msg" id="msg"></p>
  <div class="stats"><div><b>${d}</b><span>descritas</span></div><div><b>${c}</b><span>en curso</span></div><div><b>${n - d - c}</b><span>pendientes</span></div></div>
  <div class="legend"><span><i class="dot" style="background:var(--green)"></i>Descrita</span><span><i class="dot" style="background:var(--ochre)"></i>En curso</span><span><i class="dot" style="background:#fff;border:1px solid var(--mute)"></i>Pendiente</span></div>
  <div class="list">${GEO.pts.map(p => `<button class="chip s${st(p[0])}" data-n="${esc(p[0])}">${esc(p[0])}</button>`).join('')}</div>
  ${S.tiles ? `<p class="note">Mapa satelital guardado para usar sin señal (${esc(S.tiles.fecha)}).</p>` : `<p class="note">Antes de ir a terreno, descarga el mapa satelital en la pestaña Estudio para verlo sin señal.</p>`}</div>`;
  buildMap($('map'));
  V.onclick = e => { const t = e.target.closest('.chip'); if (t) go('pit', t.dataset.n); };
}
function vPit(n) {
  const p = pit(n), c = coordOf(n);
  T.innerHTML = `<button class="back" id="bk" aria-label="Volver">‹</button><h1>Calicata ${esc(n)}<small>${ESTADOS[p.estado || 0]} · ${p.hz.length} horizonte${p.hz.length == 1 ? '' : 's'}</small></h1>`;
  V.innerHTML = `<div class="pad">
  <div class="gps" id="gpsinfo">${gpsText(n)}</div>
  <div class="prof"><div class="col">${profSvg(p)}</div>
    <div>${p.hz.map((h, i) => `<div class="hz" data-i="${i}"><b>${esc(h.des)} · ${esc(h.sup)}–${esc(h.inf)} cm</b><p>${esc(capital(descr(h)))}</p></div>`).join('')}
    <button class="btn wide" id="addhz">+ Agregar horizonte</button></div></div>
  <h2>Foto del perfil completo</h2>
  <label class="photo" for="foto">${PH[n] ? `<img src="${PH[n]}" alt="Foto del perfil">` : 'Toca para tomar la foto<br>(con la huincha visible)'}<input type="file" id="foto" accept="image/*" capture="environment"></label>
  <input type="file" id="fotoGal" accept="image/*" hidden>
  <div class="btns">${PH[n] ? `<button class="btn ghost" id="fcam">Tomar otra</button><button class="btn ghost" id="fgal">Elegir de galería</button><button class="btn ghost" id="frot">Girar</button><button class="btn ghost danger" id="fdel">Borrar foto</button>` : `<button class="btn ghost" id="fgal">Elegir de galería</button>`}</div>
  <h2>Datos de la calicata</h2>
  <div class="row"><div><label>Latitud</label><input value="${c ? c[0].toFixed(6) : ''}" readonly></div><div><label>Longitud</label><input value="${c ? c[1].toFixed(6) : ''}" readonly></div></div>
  <p class="note">${p.gps ? `Coordenada tomada con GPS (±${Math.round(p.gps[2])} m). ` : 'Coordenada del KML. '}</p>
  <div class="btns"><button class="btn ghost" id="usegps">Usar mi posición GPS</button>${p.gps ? '<button class="btn ghost" id="kmlpos">Volver a la del KML</button>' : ''}</div>
  <div class="row"><div><label for="fecha">Fecha</label><input type="date" id="fecha" value="${esc(p.fecha)}"></div><div><label for="prof">Profundidad (cm)</label><input type="number" inputmode="numeric" id="prof" value="${esc(p.prof)}"></div></div>
  <div class="row"><div><label for="napa">Napa freática</label>${sel('napa', ['Sí', 'No'], p.napa)}</div><div><label for="napaProf">Napa a (cm)</label><input type="number" inputmode="numeric" id="napaProf" value="${esc(p.napaProf)}"></div></div>
  <div class="row"><div><label for="origen">Material de origen</label>${sel('origen', OPT.origen, p.origen)}</div><div><label for="drenaje">Drenaje</label>${sel('drenaje', OPT.drenaje, p.drenaje)}</div></div>
  <div class="row"><div><label for="pendiente">Pendiente</label>${sel('pendiente', OPT.pendiente, p.pendiente)}</div><div><label for="sector">Sector</label><input id="sector" value="${esc(p.sector)}"></div></div>
  <label for="por">Descrita por</label><input id="por" value="${esc(p.por || S.estudio.autor)}">
  <label for="uso">Uso actual / cultivo</label><input id="uso" value="${esc(p.uso)}">
  <label for="obs">Observaciones</label><textarea id="obs">${esc(p.obs)}</textarea>
  <label for="estado">Estado</label>${sel('estado', ESTADOS, ESTADOS[p.estado || 0])}
  <p class="msg" id="msg"></p>
  <button class="btn ghost wide" id="vermapa">Ver en el mapa</button></div>`;
  if (!p.fecha) { p.fecha = today(); }
  startGps();
  V.onclick = e => {
    const h = e.target.closest('.hz'); if (h) return editHz(n, +h.dataset.i);
    const id = e.target.id;
    if (id == 'addhz') editHz(n, -1);
    if (id == 'fcam') $('foto').click();
    if (id == 'fgal') $('fotoGal').click();
    if (id == 'frot') rotate(n);
    if (id == 'fdel') { if (e.target.dataset.ok) { delete PH[n]; p.foto = 0; putFoto(DB.cur, n, null); touch(p); vPit(n); }
      else { e.target.dataset.ok = 1; e.target.textContent = 'Toca otra vez para borrar'; setTimeout(() => { if (e.target.isConnected) { delete e.target.dataset.ok; e.target.textContent = 'Borrar foto'; } }, 4000); } }
    if (id == 'usegps') { if (!ME) { startGps(); toast('Todavía no hay señal GPS. Espera unos segundos y vuelve a tocar.', true); return; } p.gps = ME.slice(); touch(p); vPit(n); }
    if (id == 'kmlpos') { p.gps = null; touch(p); vPit(n); }
    if (id == 'vermapa') { cur = 'mapa'; render(); MAP && MAP.setView(coordOf(n), 18); }
  };
  V.oninput = e => { const id = e.target.id; if (['fecha','prof','napaProf','sector','por','uso','obs'].includes(id)) { p[id] = e.target.value; touch(p); } };
  V.onchange = e => {
    const id = e.target.id; if (id == 'foto' || id == 'fotoGal') return photo(n, e.target.files[0]);
    if (id == 'estado') { p.estado = ESTADOS.indexOf(e.target.value); p.mod = Date.now(); save(); }
    else if (['napa','origen','drenaje','pendiente'].includes(id)) { p[id] = e.target.value; touch(p); }
    if (['napa','napaProf','prof','estado'].includes(id)) vPit(n);
  };
}
function storeFoto(n, data) { PH[n] = data; const p = pit(n); p.foto = 1; putFoto(DB.cur, n, data).catch(e => toast('No se pudo guardar la foto: ' + e.message, true)); touch(p); vPit(n); }
function photo(n, f) { if (!f) return; const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => {
  const s = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); storeFoto(n, c.toDataURL('image/jpeg', .8)); }; im.src = r.result; }; r.readAsDataURL(f); }
function rotate(n) { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.height; c.height = im.width;
  const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(im, 0, 0); storeFoto(n, c.toDataURL('image/jpeg', .85)); }; im.src = PH[n]; }

function editHz(n, i) {
  const p = pit(n), last = p.hz[p.hz.length - 1];
  const h = i >= 0 ? { ...p.hz[i] } : { des: 'H' + (p.hz.length + 1), sup: last ? last.inf : 0, inf: '', color: '', munsell: '', textura: '', estTipo: '', estGrado: '', consis: '', plast: '', raicesC: '', raicesT: '', pedreg: 0, pedTipo: '', compac: '', redox: '', humedad: '', limite: '', otras: '', desc: '' };
  const sh = $('sheet'), In = $('sheetIn'), f = (id, lab, opts) => `<div><label for="h-${id}">${lab}</label>${sel('h-' + id, opts, h[id])}</div>`;
  In.innerHTML = `<header class="top"><button class="back" id="hx" aria-label="Cerrar">×</button><h1>${i >= 0 ? 'Editar' : 'Nuevo'} horizonte<small>Calicata ${esc(n)}</small></h1></header><div class="pad">
  <div class="row"><div><label for="h-des">Designación</label><input id="h-des" value="${esc(h.des)}"></div>${f('limite', 'Límite inferior', OPT.limite)}</div>
  <div class="row"><div><label for="h-sup">Desde (cm)</label><input type="number" inputmode="numeric" id="h-sup" value="${esc(h.sup)}"></div><div><label for="h-inf">Hasta (cm)</label><input type="number" inputmode="numeric" id="h-inf" value="${esc(h.inf)}"></div></div>
  <div class="row">${f('color', 'Color', Object.keys(COLORS))}<div><label for="h-munsell">Munsell</label><input id="h-munsell" value="${esc(h.munsell)}" placeholder="10YR 3/2"></div></div>
  ${f('textura', 'Textura al tacto', OPT.textura)}
  <div class="row">${f('estTipo', 'Estructura', OPT.estTipo)}${f('estGrado', 'Grado', OPT.estGrado)}</div>
  <div class="row">${f('consis', 'Consistencia (húmedo)', OPT.consis)}${f('compac', 'Compactación', OPT.compac)}</div>
  <div class="row">${f('raicesC', 'Raíces', OPT.raicesC)}${f('raicesT', 'Tamaño de raíces', OPT.raicesT)}</div>
  <div class="row">${f('pedTipo', 'Pedregosidad', OPT.pedTipo)}<div><label for="h-pedreg">% piedras</label><input type="number" inputmode="numeric" id="h-pedreg" value="${esc(h.pedreg)}"></div></div>
  <div class="row">${f('redox', 'Óxido-reducción', OPT.redox)}${f('humedad', 'Humedad', OPT.humedad)}</div>
  <label for="h-otras">Otras características físicas</label><input id="h-otras" value="${esc(h.otras)}">
  <label for="h-desc">Descripción que irá al informe (se arma sola; puedes corregirla)</label><textarea id="h-desc">${esc(h.desc || capital(descr(h)))}</textarea>
  <p class="msg" id="hmsg"></p>
  <button class="btn wide" id="hs">Guardar horizonte</button>${i >= 0 ? '<button class="btn ghost danger wide" id="hd">Eliminar horizonte</button>' : ''}</div>`;
  sh.hidden = false; sh.scrollTop = 0;
  let manual = !!h.desc && h.desc != capital(descr(h));
  const read = () => Object.keys(h).forEach(k => { const el = $('h-' + k); if (el && k != 'desc') h[k] = ['sup', 'inf', 'pedreg'].includes(k) ? (el.value === '' ? '' : +el.value) : el.value; });
  In.oninput = e => { if (e.target.id == 'h-desc') { manual = true; return; } read(); if (!manual) $('h-desc').value = capital(descr(h)); };
  In.onchange = In.oninput;
  In.onclick = e => { const id = e.target.id;
    if (id == 'hx') sh.hidden = true;
    if (id == 'hs') { read(); if (h.inf !== '' && +h.inf <= +h.sup) { $('hmsg').className = 'msg err'; $('hmsg').textContent = 'La profundidad "hasta" debe ser mayor que "desde".'; return; }
      h.desc = manual ? $('h-desc').value : ''; if (i >= 0) p.hz[i] = h; else p.hz.push(h); p.hz.sort((a, b) => a.sup - b.sup); touch(p); sh.hidden = true; vPit(n); }
    if (id == 'hd') { if (e.target.dataset.ok) { p.hz.splice(i, 1); touch(p); sh.hidden = true; vPit(n); } else { e.target.dataset.ok = 1; e.target.textContent = 'Toca otra vez para eliminar'; } } };
}
const hzText = h => h.desc || capital(descr(h));

function vEstudio() {
  const ids = Object.keys(DB.studies), e = S && S.estudio;
  T.innerHTML = `<h1>Estudios<small>${ids.length} en este celular</small></h1>`;
  const F = [['cliente', 'Razón social del solicitante'], ['rut', 'RUT del solicitante'], ['proyecto', 'Nombre del proyecto'], ['predio', 'Predio'], ['comuna', 'Comuna y región'], ['cot', 'N° de cotización'], ['fecha', 'Fecha de muestreo', 'date'], ['autor', 'Elaborado por'], ['equipo', 'Equipo de terreno']];
  V.innerHTML = `<div class="pad">
  ${ids.map(id => { const s = DB.studies[id], o = id == DB.cur; return `<div class="hz" data-sid="${esc(id)}" style="${o ? 'border:2px solid var(--soil)' : ''}"><b>${esc(s.estudio.proyecto || 'Sin nombre')}${o ? ' · abierto' : ''}</b><p>${esc(s.estudio.cliente || 'Cliente sin completar')} · ${s.geo.pts.length} calicatas · ${Object.values(s.pits).filter(p => p.estado == 2).length} descritas</p></div>`; }).join('')}
  <button class="btn wide" id="newst">+ Nuevo estudio desde KML o KMZ</button><input type="file" id="kml" hidden>
  <p class="msg" id="msg"></p>
  ${S ? `
  <h2>Mapa para usar sin señal</h2>
  <p class="note">${S.tiles ? `Descargado el ${esc(S.tiles.fecha)} (${S.tiles.n} imágenes).` : 'Hazlo con internet antes de ir a terreno. Son unos ' + tileList().length + ' archivos.'}</p>
  <div class="bar"><i id="tbar"></i></div><p class="note" id="ttxt"></p>
  <button class="btn ghost wide" id="dltiles">${S.tiles ? 'Volver a descargar el mapa satelital' : 'Descargar mapa satelital del predio'}</button>
  <h2>Trabajo en equipo</h2>
  <p class="note">El jefe de terreno crea el estudio y comparte el archivo con el equipo. Cada persona importa ese archivo, describe sus calicatas y al final comparte su avance. Al importar, la app junta todo y en cada calicata conserva la versión más reciente.</p>
  <div class="btns"><button class="btn ghost" id="exp">Compartir avance</button><button class="btn ghost" id="imp">Importar avance</button></div><input type="file" id="impf" hidden>
  <h2>Datos del estudio abierto</h2>
  ${F.map(([k, l, t]) => `<label for="e-${k}">${l}</label><input id="e-${k}" ${t ? `type="${t}"` : ''} value="${esc(e[k])}">`).join('')}
  <label for="e-obj">Objetivo del estudio</label><textarea id="e-obj">${esc(e.obj)}</textarea>
  <p class="note">Deslinde: ${GEO.poly.length ? 'polígono del predio y ' : ''}${GEO.pts.length} calicatas.</p>
  <button class="btn ghost danger wide" id="delst">Eliminar este estudio</button>` : `<p class="note">Prepara el archivo en Google Earth: cada calicata como un punto con su número como nombre y el deslinde como un polígono.</p>`}
  <p class="note" style="margin-top:24px">Los datos y fotos se guardan solo en este celular. Comparte tu avance seguido como respaldo.</p><p class="note">Versión de la app: ${VERSION}</p></div>`;
  V.onclick = async ev => {
    const s = ev.target.closest('[data-sid]'); if (s) { await use(s.dataset.sid); save(); go('mapa'); return; }
    const id = ev.target.id;
    if (id == 'newst') $('kml').click();
    if (id == 'imp') $('impf').click();
    if (id == 'exp') exportStudy().catch(err => toast(err.message, true));
    if (id == 'dltiles') { ev.target.disabled = true; try { const f = await downloadTiles(); toast(f ? `Mapa guardado, pero ${f} imágenes fallaron. Vuelve a intentarlo con mejor señal.` : 'Mapa satelital guardado. Ya puedes verlo sin señal.', !!f); } catch (err) { toast(err.message, true); } ev.target.disabled = false; }
    if (id == 'delst') { if (ev.target.dataset.ok) { const sid = DB.cur; Object.keys(PH).forEach(n => putFoto(sid, n, null)); delete DB.studies[sid]; await use(Object.keys(DB.studies)[0]); save(); vEstudio(); }
      else { ev.target.dataset.ok = 1; ev.target.textContent = 'Toca otra vez: se borran sus calicatas y fotos'; } }
  };
  V.onchange = async ev => {
    const f = ev.target.files && ev.target.files[0]; if (!f) return;
    if (ev.target.id == 'kml') { try { const n = await importKml(f); vEstudio(); toast(`Estudio creado con ${n} calicatas. Completa los datos del cliente aquí abajo.`); } catch (err) { toast(err.message, true); } }
    if (ev.target.id == 'impf') { try { const r = await importStudy(f); vEstudio(); toast(r); } catch (err) { toast(err.message, true); } }
  };
  V.oninput = ev => { if (!ev.target.id.startsWith('e-')) return; const k = ev.target.id.slice(2); if (k in e) { e[k] = ev.target.value; save(); } };
}

/* ---------- compartir e importar avance ---------- */
async function exportStudy() {
  const data = { app: 'calicatas', v: 1, id: DB.cur, exportado: new Date().toISOString(), study: S, fotos: PH };
  const name = `${safeName(S.estudio.proyecto)}_${safeName(S.estudio.autor || 'avance')}_${today()}.json`;
  const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name == 'AbortError') return; } }
  download(name, file);
}
async function importStudy(f) {
  let d; try { d = JSON.parse(await f.text()); } catch (e) { throw new Error('El archivo no es un avance de esta app.'); }
  if (!d || d.app != 'calicatas' || !d.study || !d.id) throw new Error('El archivo no es un avance de esta app.');
  const fotos = d.fotos || {};
  if (!DB.studies[d.id]) {
    DB.studies[d.id] = d.study; for (const n in fotos) await putFoto(d.id, n, fotos[n]);
    await use(d.id); save(); return `Estudio "${d.study.estudio.proyecto}" agregado.`;
  }
  const mine = DB.studies[d.id]; let upd = 0;
  for (const n in d.study.pits) { const a = mine.pits[n], b = d.study.pits[n];
    if (!a || (b.mod || 0) > (a.mod || 0)) { mine.pits[n] = b; upd++; await putFoto(d.id, n, b.foto ? fotos[n] : null); } }
  for (const k in d.study.estudio) if (!mine.estudio[k] && d.study.estudio[k]) mine.estudio[k] = d.study.estudio[k];
  await use(d.id); save();
  return upd ? `Se actualizaron ${upd} calicata${upd == 1 ? '' : 's'} con el avance importado.` : 'Tu información ya estaba al día; no hubo cambios.';
}

function vInforme() {
  if (!S) return noStudy();
  const e = S.estudio, ds = GEO.pts.filter(p => S.pits[p[0]] && S.pits[p[0]].hz.length);
  T.innerHTML = `<h1>Vista previa del informe<small>${ds.length} calicata${ds.length == 1 ? '' : 's'} con horizontes</small></h1>`;
  const v = x => x ? esc(x) : '<span style="color:var(--mute)">por completar</span>';
  V.innerHTML = `<div class="pad"><div class="rep">
  <h3 style="margin-top:0;font-size:20px">Informe de descripción de calicatas</h3>
  <div class="scroll"><table><tr><th>Cliente</th><td>${v(e.cliente)}${e.rut ? ' (RUT ' + esc(e.rut) + ')' : ''}</td></tr><tr><th>Proyecto</th><td>${v(e.proyecto)}</td></tr><tr><th>Predio</th><td>${v(e.predio)}</td></tr><tr><th>Ubicación</th><td>${v(e.comuna)}</td></tr><tr><th>Cotización</th><td>${v(e.cot)}</td></tr><tr><th>Fecha de muestreo</th><td>${v(e.fecha)}</td></tr><tr><th>Elaborado por</th><td>${v(e.autor)}</td></tr></table></div>
  <h3>Ubicación de las calicatas</h3><div style="position:relative;height:240px;background:var(--card);border-radius:8px" id="rmap"><svg style="position:absolute;inset:0;width:100%;height:100%"></svg></div><p class="cap">Figura 1. Deslinde del predio y ubicación de las calicatas.</p>
  <h3>Descripción de los perfiles</h3>
  ${ds.length ? ds.map(([n], k) => { const p = S.pits[n]; return `<h3>Calicata ${esc(n)}${p.napa == 'Sí' && p.napaProf ? ` <span style="font-weight:400;color:var(--mute)">· napa a ${esc(p.napaProf)} cm</span>` : ''}</h3>
    <div class="scroll"><table><tr><th>Horizonte</th><th>Profundidad</th><th>Descripción de terreno</th><th>Textura</th></tr>${p.hz.map(h => `<tr><td>${esc(h.des)}</td><td style="white-space:nowrap">${esc(h.sup)}–${esc(h.inf)} cm</td><td>${esc(hzText(h))}</td><td>${esc(h.textura)}</td></tr>`).join('')}</table></div>
    ${PH[n] ? `<img src="${PH[n]}" alt="" style="margin-top:8px;border-radius:8px;width:100%"><p class="cap">Figura ${k + 2}. Perfil de la calicata ${esc(n)}.</p>` : '<p class="cap">Sin foto del perfil todavía.</p>'}`; }).join('') : '<p class="note">Todavía no hay calicatas con horizontes.</p>'}
  </div><p class="note">La descarga del informe en Word viene en la próxima versión.</p></div>`;
  const box = $('rmap'), svg = box.querySelector('svg'); const draw = () => { svg.innerHTML = mapSvg(box.clientWidth, box.clientHeight); };
  new ResizeObserver(draw).observe(box);
  V.onclick = null;
}

function render() {
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.v == (cur == 'pit' ? 'mapa' : cur)));
  V.oninput = null; V.onchange = null; V.onclick = null;
  if (cur != 'mapa') killMap();
  if (cur == 'mapa') vMapa(); else if (cur == 'pit' && S) vPit(curPit); else if (cur == 'estudio') vEstudio(); else vInforme();
  if (cur != 'pit') curPit = null;
  T.onclick = e => { if (e.target.id == 'bk') go('mapa'); };
}
function go(v, n) { cur = v; curPit = n ?? null; window.scrollTo(0, 0); render(); }
document.querySelector('.tabs').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.v); };

(async () => {
  try { const d = await tx('kv', 'readonly', s => s.get('db')); if (d && d.studies) DB = d; } catch (e) { console.error(e); }
  await use(DB.cur);
  if (!S) cur = 'estudio';
  render();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && (location.protocol == 'https:' || location.hostname == 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
})();
