'use strict';
/* Virtuální cesta kolem světa a odznaky. Funkce a data z app.js se používají až při vykreslení. */
const RAD = Math.PI / 180;
const vec = (lat, lon) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
// Bod na nejkratší spojnici dvou míst na kouli, t = 0 až 1.
function between(a, b, t) {
  const w = angle(a, b); if (w < 1e-9) return a;
  const p = Math.sin((1 - t) * w) / Math.sin(w), q = Math.sin(t * w) / Math.sin(w);
  return [0, 1, 2].map(i => p * a[i] + q * b[i]);
}
let STOPS, SV, LEGS, AT, LOOP, routeOn;
// Přepočítá pomocná pole, když se změní vybraná trasa (db.route).
function useRoute() {
  if (routeOn === db.route) return; routeOn = db.route; STOPS = ROUTES[routeOn].stops;
  SV = STOPS.map(s => vec(s[1], s[2]));
  LEGS = STOPS.slice(1).map(x => x[3]); // km pěšky, 0 = přeprava lodí
  AT = LEGS.reduce((a, d) => [...a, a.at(-1) + d], [0]); // km od startu ke každému městu
  LOOP = AT.at(-1);
}

// Zápisy v čase: dny, a za měsíce bez denních zápisů měsíční souhrny (k poslednímu dni měsíce).
const up = x => Math.ceil(x - 1e-6); // zaokrouhlení nahoru bez chyby desetinných čísel
function timeline() {
  const has = new Set(Object.keys(db.days).map(k => k.slice(0, 7)));
  const m = Object.entries(db.months).filter(([ym]) => !has.has(ym)).map(([ym, r]) => [`${ym}-${pad(daysIn(ym))}`, r, true]);
  return [...Object.entries(db.days).map(([k, r]) => [k, r, false]), ...m].sort((a, b) => a[0] < b[0] ? -1 : 1);
}
const when = (k, isMonth) => isMonth ? `${+k.slice(5, 7)}/${k.slice(0, 4)}` : fmtDate(k, { day: 'numeric', month: 'numeric', year: 'numeric' });

const LANDV = LAND.map(ring => { const o = []; for (let i = 0; i < ring.length; i += 2) o.push(vec(ring[i + 1] / 10, ring[i] / 10)); return o; });
// Pevniny oříznuté obzorem. Kde pobřeží zmizí za okraj, pokračuje se po okraji po směru hodin k nejbližšímu místu,
// kde se nějaké pobřeží zase vynoří (obrysy jsou vedené tak, že pevnina je vpravo).
function clipLand(proj, xy) {
  let out = ''; const runs = [];
  const edge = (a, b) => { const t = a[2] / (a[2] - b[2]), x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, l = Math.hypot(x, y) || 1; return [x / l, y / l, 0]; };
  for (const ring of LANDV) {
    const p = ring.map(proj), n = p.length, vis = p.map(q => q[2] > 0);
    if (vis.every(Boolean)) { out += 'M' + p.map(xy).join('L') + 'Z'; continue; }
    for (let i = 0; i < n; i++) {
      if (!vis[i] || vis[(i + n - 1) % n]) continue; // začátek viditelného úseku
      const run = [edge(p[(i + n - 1) % n], p[i])]; let k = i;
      while (vis[k]) { run.push(p[k]); k = (k + 1) % n; }
      run.push(edge(p[(k + n - 1) % n], p[k])); runs.push(run);
    }
  }
  const TAU = Math.PI * 2, ang = q => Math.atan2(q[1], q[0]), start = runs.map(r => ang(r[0])), used = runs.map(() => false);
  for (let i = 0; i < runs.length; i++) {
    if (used[i]) continue;
    const pts = []; let c = i;
    do {
      used[c] = true; pts.push(...runs[c]);
      const a = ang(runs[c].at(-1)); let best = -1, gap = Infinity;
      start.forEach((b, k) => { const g = ((a - b) % TAU + TAU) % TAU; if (g < gap && (!used[k] || k === i)) { gap = g; best = k; } });
      for (let g = .07; g < gap; g += .07) pts.push([Math.cos(a - g), Math.sin(a - g), 0]);
      c = best;
    } while (c !== i);
    out += 'M' + pts.map(xy).join('L') + 'Z';
  }
  return out;
}
// Kde na trase jsi: bod na kouli a střed výchozího pohledu.
function spot(km) {
  const pos = km % LOOP; let leg = AT.findIndex((a, i) => i && pos < a) - 1; if (leg < 0) leg = LEGS.length - 1;
  const here = between(SV[leg], SV[leg + 1], (pos - AT[leg]) / LEGS[leg]);
  return { pos, here, lat: Math.asin(here[2]) - 6 * RAD, lon: Math.atan2(here[1], here[0]) };
}
// Pohled na kouli: střed (šířka a délka v radiánech) a přiblížení z. Souřadnice obrázku jsou 0 až 320.
const R = 150, C = 160, ZOOM = 6;
function look(lat0, lon0, z) {
  const sl = Math.sin(lat0), cl = Math.cos(lat0), so = Math.sin(lon0), co = Math.cos(lon0);
  const proj = v => { const a = v[0] * co + v[1] * so; return [-v[0] * so + v[1] * co, cl * v[2] - sl * a, sl * v[2] + cl * a]; };
  const at = p => [C + p[0] * R * z, C - p[1] * R * z];
  return { proj, at, xy: p => at(p).map(v => v.toFixed(1)).join(','), seen: p => p[2] > .02 && Math.hypot(p[0], p[1]) * z <= 1 };
}
const shown = (i, z) => STOPS[i][5] || z >= 2.2; // menší místa až po přiblížení
function globe(km, lat0 = spot(km).lat, lon0 = spot(km).lon, z = 1, sel = -1) {
  const { pos, here } = spot(km), { proj, at, xy, seen } = look(lat0, lon0, z);
  const land = clipLand(proj, xy);
  const ships = STOPS.slice(1).map((x, i) => { if (x[3]) return ''; let d = '', pen = false; for (let j = 0; j <= 60; j++) { const p = proj(between(SV[i], SV[i + 1], j / 60)); if (p[2] <= 0) { pen = false; continue; } d += (pen ? 'L' : 'M') + xy(p); pen = true; } return d; }).join('');
  const line = (from, to) => { let d = '', pen = false; for (let i = 0; i < LEGS.length; i++) { const a = Math.max(from, AT[i]), b = Math.min(to, AT[i + 1]); if (b <= a) { pen = false; continue; } const n = Math.max(2, Math.ceil((b - a) / 150)); for (let j = 0; j <= n; j++) { const p = proj(between(SV[i], SV[i + 1], (a + (b - a) * j / n - AT[i]) / LEGS[i])); if (p[2] <= 0) { pen = false; continue; } d += (pen ? 'L' : 'M') + xy(p); pen = true; } } return d; };
  const dots = STOPS.slice(0, -1).map((st, i) => { const p = proj(SV[i]); if (!seen(p) || !(i === sel || shown(i, z))) return ''; const [x, y] = at(p); return `<circle cx="${x}" cy="${y}" r="${i === sel ? 6.5 : st[5] ? 4 : 3}" fill="${AT[i] <= pos ? 'var(--s)' : '#fff'}" stroke="${i === sel ? '#ffd23f' : '#0b1a2c'}" stroke-width="${i === sel ? 3 : 1.5}"/>`; }).join('');
  let label = '';
  if (sel >= 0) { const p = proj(SV[sel]); if (seen(p)) { const [x, y] = at(p), n = STOPS[sel][0], wd = n.length * 7.6 + 16, lx = Math.max(2, Math.min(318 - wd, x - wd / 2)), ly = y > 285 ? y - 34 : y + 11; label = `<g><rect x="${lx}" y="${ly}" width="${wd}" height="23" rx="7" fill="#0b1a2c"/><text x="${lx + wd / 2}" y="${ly + 16}" text-anchor="middle" fill="#fff" font-size="13.5" font-weight="650">${n}</text></g>`; } }
  const h = proj(here), [x, y] = at(h);
  const pin = !seen(h) ? '' : `<g transform="translate(${x} ${y})"><path d="M0,0L-14.5,-21A18,18 0 1 1 14.5,-21Z" fill="#07090b" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><g fill="none" stroke-width="4"><circle cy="-32" r="13" stroke="var(--s)"/><circle cy="-32" r="8" stroke="var(--w)"/><circle cy="-32" r="3" stroke="var(--b)"/></g></g>`;
  return `<clipPath id="disc"><circle cx="${C}" cy="${C}" r="${R}"/></clipPath><circle cx="${C}" cy="${C}" r="${R}" fill="#1b6fbd"/><g clip-path="url(#disc)"><path d="${land}" fill="#eef4f9"/><path d="${ships}" fill="none" stroke="#9fe3ff" stroke-width="1.8" stroke-dasharray="1 5" stroke-linecap="round"/><path d="${line(pos, LOOP)}" fill="none" stroke="#0b1a2c" stroke-width="1.6" stroke-dasharray="4 4" opacity=".55"/><path d="${line(0, pos)}" fill="none" stroke="var(--s)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>${dots}${pin}${label}`;
}

/* Ovládání zeměkoule: jeden prst otáčí, dva přibližují, klepnutí vybere město.
   Prsty chytá průhledný kruh nad koulí, okolí dál posouvá stránku. */
function globeControl(km, reached) {
  const svg = $('.globe svg'), ball = $('.spin'), back = $('#home'), info = $('.city'), home = spot(km), hint = info.innerHTML;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = new Map();
  let { lat, lon } = home, z = 1, sel = -1, vx = 0, vy = 0, lastT = 0, raf = 0, due = false, tap = null;
  const draw = () => { svg.innerHTML = globe(km, lat, lon, z, sel); };
  const soon = () => { if (due) return; due = true; requestAnimationFrame(() => { due = false; if (svg.isConnected) draw(); }); };
  const loop = f => { cancelAnimationFrame(raf); const run = t => { if (!svg.isConnected) return; if (f(t)) raf = requestAnimationFrame(run); }; raf = requestAnimationFrame(run); };
  const turn = (dx, dy) => {
    const r = ball.clientWidth / 2 * z;
    lon -= dx / r; lat = Math.max(-1.45, Math.min(1.45, lat + dy / r));
    lon = Math.atan2(Math.sin(lon), Math.cos(lon)); back.hidden = false;
  };
  const grip = () => { // střed prstů a jejich vzdálenost
    const p = [...touch.values()], x = p.reduce((a, q) => a + q.x, 0) / p.length, y = p.reduce((a, q) => a + q.y, 0) / p.length;
    return { x, y, d: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
  };
  ball.addEventListener('pointerdown', e => {
    if (touch.size > 1) return;
    cancelAnimationFrame(raf); ball.setPointerCapture(e.pointerId);
    touch.set(e.pointerId, { x: e.clientX, y: e.clientY }); vx = vy = 0; lastT = e.timeStamp;
    tap = touch.size === 1 ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
  });
  ball.addEventListener('pointermove', e => {
    if (!touch.has(e.pointerId)) return;
    const a = grip(); touch.set(e.pointerId, { x: e.clientX, y: e.clientY }); const b = grip();
    if (tap) { if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8) { touch.set(e.pointerId, { x: tap.x, y: tap.y }); return; } tap = null; }
    if (a.d > 20 && b.d > 20) { z = Math.max(1, Math.min(ZOOM, z * b.d / a.d)); vx = vy = 0; back.hidden = false; }
    const dx = b.x - a.x, dy = b.y - a.y, dt = Math.max(1, e.timeStamp - lastT); lastT = e.timeStamp;
    if (touch.size === 1) { vx = vx * .6 + dx / dt * .4; vy = vy * .6 + dy / dt * .4; }
    turn(dx, dy); soon();
  });
  const end = e => {
    if (!touch.delete(e.pointerId)) return;
    if (tap && e.type === 'pointerup' && e.timeStamp - tap.t < 500) { const t = tap; tap = null; return pick(t); }
    tap = null;
    if (touch.size || calm || e.timeStamp - lastT > 80 || Math.hypot(vx, vy) < .05) return;
    let t0 = performance.now(); // dojezd
    loop(t => { const dt = Math.min(40, Math.max(0, t - t0)); t0 = t; turn(vx * dt, vy * dt); const k = Math.exp(-dt / 320); vx *= k; vy *= k; draw(); return Math.hypot(vx, vy) > .015; });
  };
  ball.addEventListener('pointerup', end); ball.addEventListener('pointercancel', end);
  for (const t of ['touchmove', 'gesturestart']) ball.addEventListener(t, e => e.preventDefault(), { passive: false });
  function pick(t) {
    const b = ball.getBoundingClientRect(), u = 2 * R / b.width, x = C - R + (t.x - b.left) * u, y = C - R + (t.y - b.top) * u;
    const { proj, at, seen } = look(lat, lon, z), dist = p => { const q = proj(p); return seen(q) ? Math.hypot(at(q)[0] - x, at(q)[1] - y) : Infinity; };
    const sel0 = sel; let best = 24 * u; sel = -1;
    SV.slice(0, -1).forEach((v, i) => { if (i !== sel0 && !shown(i, z)) return; const d = dist(v); if (d < best) { best = d; sel = i; } });
    const h = proj(home.here), [hx, hy] = at(h), onPin = sel < 0 && seen(h) && Math.hypot(hx - x, hy - 32 - y) < 24 * u;
    info.innerHTML = sel >= 0 ? cityInfo(sel, km, reached) : onPin ? hereInfo(km) : hint; draw();
  }
  back.addEventListener('click', () => {
    const a = lat, b = lon, c = z, d = Math.atan2(Math.sin(home.lon - b), Math.cos(home.lon - b)), t0 = performance.now(); back.hidden = true;
    loop(t => { const p = calm ? 1 : Math.min(1, Math.max(0, (t - t0) / 500)), q = 1 - (1 - p) ** 3; lat = a + (home.lat - a) * q; lon = b + d * q; z = c + (1 - c) * q; if (p === 1) ({ lat, lon } = home); draw(); return p < 1; });
  });
}
const cityInfo = (i, km, reached) => {
  const loops = Math.floor(km / LOOP), at = loops * LOOP + AT[i], hit = reached.find(r => Math.abs(r.at - at) < .01);
  const state = i === 0 && !loops ? 'Tady cesta začíná i končí.' : hit ? `Dorazil jsi ${hit.on}.` : `Zbývá ti ${nf0.format(up(at - km))} km.`;
  return `<b>${STOPS[i][0]}</b><span>${nf0.format(AT[i])}. km cesty. ${state}</span>`;
};
const hereInfo = km => { const p = km % LOOP, n = AT.findIndex(a => a > p + 1e-6); return `<b>Tady jsi</b><span>Úsek ${STOPS[n - 1][0]} – ${STOPS[n][0]}, hotovo ${nf0.format((p - AT[n - 1]) / LEGS[n - 1] * 100)} %.</span>`; };

/* ---------- Termín dokončení cesty ---------- */
// Dnešní den se do náskoku nepočítá, dokud neskončí, aby rozepsaný den nevypadal jako zpoždění.
const daysTo = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 864e5);
function planState() {
  useRoute(); const { from, to } = db.plan; if (!to) return null;
  const t = today(), d0 = t > from ? t : from; let km = 0, base = 0, before = 0, now = 0, end = '';
  for (const [k, r, mon] of timeline()) {
    const v = (r.w || 0) + (r.b || 0); km += v;
    if (k < from) base += v; if (k < d0) before += v; if (k === t && !mon) now = v;
    if (!end && km >= LOOP) end = when(k, mon);
  }
  const run = daysTo(d0, to) + 1, total = daysTo(from, to) + 1, plan = base + Math.max(0, LOOP - base) * Math.min(1, daysTo(from, d0) / total);
  return { km, left: Math.max(0, LOOP - km), end, days: daysTo(t, to), need: run > 0 ? Math.max(0, LOOP - before) / run : null, now, started: t > from, begun: t >= from, diff: before - plan, to };
}
const day3 = k => fmtDate(k, { day: 'numeric', month: 'numeric', year: 'numeric' });
function planBar() {
  const el = $('#planBar'), p = ui.tab === 'stats' && ui.s === 'trip' ? null : planState(); el.hidden = !p; if (!p) return;
  el.innerHTML = p.end ? `<span class="pc"><small>Cesta kolem světa</small><b>Hotovo, jsi doma!</b></span>` : `<span class="pc"><small>Do Hradce zbývá</small><b class="num">${nf0.format(up(p.left))} km</b></span><span class="pc"><small>Do ${day3(p.to)}</small><b class="num">${p.days >= 0 ? dnu(p.days) : 'termín uplynul'}</b></span>`
    + (ui.tab === 'day' && p.need ? `<span class="pn">${todayLine(p)}</span>` : '');
}
const todayLine = p => !p.begun ? `Od ${day3(db.plan.from)} potřebuješ ${nf1.format(p.need)} km denně` : p.now >= p.need ? `Dnešních ${nf1.format(p.need)} km máš splněno` : `Dnes potřebuješ ${nf1.format(p.need)} km, máš ${nf1.format(p.now)} km`;
function planCard() {
  const p = planState();
  if (!p) return `<div class="card"><div class="row"><b>Termín dokončení</b><button class="link" id="planEdit">Nastavit</button></div></div>`;
  const head = `<div class="card"><div class="row"><b>Cíl: Hradec Králové ${day3(p.to)}</b><button class="link" id="planEdit">Upravit</button></div>`;
  if (p.end) return head + `<p class="muted">Celou cestu jsi dokončil ${p.end}. Gratulace!</p></div>`;
  const state = !p.need ? 'Termín už uplynul. Můžeš si nastavit nový.' : Math.abs(p.diff) < .5 || !p.started ? (p.started ? 'Jdeš přesně podle plánu.' : '') : p.diff > 0 ? `Jsi napřed o ${nf0.format(p.diff)} km.` : `Jsi pozadu o ${nf0.format(-p.diff)} km.`;
  return head + `<div class="pgrid"><div><small>Zbývá</small><b class="num">${nf0.format(up(p.left))} km</b></div><div><small>Do termínu</small><b class="num">${p.days >= 0 ? dnu(p.days) : '–'}</b></div><div><small>Denně</small><b class="num">${p.need ? nf1.format(p.need) + ' km' : '–'}</b></div></div>
  <p class="muted">${[state, p.need ? todayLine(p) + '.' : ''].filter(Boolean).join(' ')} Počítá se chůze i kolo.</p></div>`;
}
function planDialog() {
  const on = !!db.plan.to;
  openDlg(`<h2>Termín dokončení cesty</h2><p class="muted">Den, kdy chceš být zpátky v Hradci Králové. Denní cíl se přepočítá sám.</p><div class="field"><label for="p-to">Datum</label><input type="date" id="p-to" min="${addDays(today(), 1)}" max="2099-12-31" value="${db.plan.to || '2032-02-23'}"></div><div class="hint" id="ph"></div>${on ? '<button class="link danger" id="planOff" style="margin-top:10px">Vypnout odpočet</button>' : ''}<div class="row" style="margin-top:14px"><button class="btn2" data-close>Zrušit</button><button class="btn" id="planSave">Uložit</button></div>`);
}
function savePlan(to) {
  if (to !== null && (!isDate(to) || to <= today() || to > '2099-12-31')) { $('#ph').className = 'hint err'; $('#ph').textContent = 'Vyber datum v budoucnosti.'; return; }
  db.plan.to = to || ''; save(); $('#dlg').close(); render(); toast(to ? `Termín ${day3(to)} uložen` : 'Odpočet vypnutý');
}

// Přehled úseků trasy: kolik z každého je hotovo.
function sections(pos) {
  const out = []; STOPS.forEach((x, i) => { const l = out.at(-1); if (!l || l.n !== x[4]) out.push({ n: x[4], a: AT[i] - x[3], b: AT[i] }); else l.b = AT[i]; });
  return `<div class="card scroll"><h2>Úseky trasy</h2><table><thead><tr><th>Úsek</th><th>Délka</th><th>Hotovo</th></tr></thead><tbody>${out.map(u => { const p = Math.max(0, Math.min(1, (pos - u.a) / (u.b - u.a))); return `<tr><td>${u.n}</td><td>${nf0.format(u.b - u.a)} km</td><td>${p >= 1 ? '✓' : p > 0 ? nf0.format(Math.floor(p * 100)) + ' %' : '–'}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function tripView() {
  useRoute();
  const y = today().slice(0, 4), rows = timeline().filter(([k]) => ui.trip === 'all' || k.slice(0, 4) === y);
  let km = 0; const reached = [];
  for (const [k, r, mon] of rows) {
    const before = km; km += (r.w || 0) + (r.b || 0);
    for (let n = Math.floor(before / LOOP); n <= Math.floor(km / LOOP); n++) AT.forEach((a, i) => { const at = n * LOOP + a; if (i && at > before && at <= km) reached.push({ name: STOPS[i][0], at, on: when(k, mon) }); });
  }
  const pos = km % LOOP, next = AT.findIndex(a => a > pos + 1e-6), left = AT[next] - pos;
  const from = addDays(today(), -30), last = rows.filter(([k, , mon]) => !mon && k >= from), pace = last.reduce((a, [, r]) => a + (r.w || 0) + (r.b || 0), 0) / 30;
  const loops = Math.floor(km / LOOP);
  ui.km = km; ui.reached = [...reached];
  return `<div class="seg" role="group" aria-label="Od kdy počítat">${[['all', 'Od začátku'], ['year', 'Letos']].map(([k, n]) => `<button data-trip="${k}" aria-pressed="${ui.trip === k}">${n}</button>`).join('')}</div>
  <div class="globe"><div class="ball"><svg viewBox="0 0 320 320" role="img" aria-label="Zeměkoule s tvojí cestou, otáčí se prstem">${globe(km)}</svg><div class="spin"></div><button class="icon" id="home" aria-label="Zpět na moji polohu" hidden><svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button></div><div class="city" aria-live="polite"><span>Klepni na město a uvidíš podrobnosti. Dvěma prsty přiblížíš.</span></div><div class="gl"><div><span>Ušel a ujel jsi</span><b class="num">${nf0.format(km)} km</b></div><div><span>Další: ${STOPS[next][0]}</span><b class="num">${nf0.format(up(left))} km</b></div></div></div>
  ${planCard()}<div class="card"><h2>Trasa</h2><div class="seg" role="group" aria-label="Trasa">${Object.entries(ROUTES).map(([k, r]) => `<button data-route="${k}" aria-pressed="${db.route === k}">${r.name}</button>`).join('')}</div><div class="muted">${ROUTES[db.route].note} Tvoje kilometry se přepnutím nemění.</div></div>
  <div class="card"><div class="row"><b>Cesta kolem světa${loops ? `, ${loops + 1}. kolo` : ''}</b><span class="num">${nf1.format(pos / LOOP * 100)} %</span></div><div class="prog"><i style="width:${pos / LOOP * 100}%;background:var(--s)"></i></div>
  <div class="muted">${nf0.format(LOOP)} km po souši z Hradce Králové zpět do Hradce Králové. Moře se překonává lodí (tečkovaně) a do kilometrů se nepočítá.${pace > .5 ? ` Tempem posledních 30 dní budeš v dalším místě asi za ${dnu(Math.ceil(left / pace))}.` : ''}</div></div>
  ${sections(pos)}
  ${reached.length ? `<div class="card scroll"><h2>Navštívená místa</h2><table><thead><tr><th>Místo</th><th>Km</th><th>Kdy</th></tr></thead><tbody>${reached.reverse().slice(0, ui.allStops ? undefined : 8).map(r => `<tr><td>${r.name}</td><td>${nf0.format(r.at)}</td><td>${r.on}</td></tr>`).join('')}</tbody></table>${reached.length > 8 ? `<button class="btn2 wide2" id="allStops">${ui.allStops ? 'Zobrazit méně' : `Zobrazit všech ${reached.length}`}</button>` : ''}</div>` : ''}`;
}

const BADGES = [
  ['Kroky za den', 's', [10000, 15000, 20000, 30000, 40000], 'kroků'], ['Pěšky za den', 'w', [10, 15, 20, 30, 42.2], 'km'], ['Kolo za den', 'b', [10, 25, 50, 75, 100], 'km'],
  ['Série s cílem', 's', [3, 7, 14, 30, 60], 'dní'], ['Kroky za měsíc', 's', [2e5, 3e5, 4e5, 5e5, 6e5], 'kroků'],
  ['Kroky celkem', 's', [1e6, 5e6, 1e7, 2.5e7, 5e7], 'kroků'], ['Pěšky celkem', 'w', [500, 1000, 5000, 10000, 20000], 'km'], ['Kolo celkem', 'b', [100, 500, 1000, 5000, 10000], 'km'],
];
function badgeData() {
  const best = BADGES.map(() => 0), dates = BADGES.map(() => []);
  const hit = (i, v, on) => { if (v > best[i]) best[i] = v; BADGES[i][2].forEach((lim, n) => { if (v >= lim && !dates[i][n]) dates[i][n] = on; }); };
  const tot = { s: 0, w: 0, b: 0 }, mon = {}; let run = 0, prev = null;
  for (const [k, r, isM] of timeline()) {
    const on = when(k, isM), ym = k.slice(0, 7);
    if (!isM) {
      hit(0, r.s || 0, on); hit(1, r.w || 0, on); hit(2, r.b || 0, on);
      const ok = db.set.goals.s > 0 && r.s >= db.set.goals.s;
      run = ok ? (prev && addDays(prev, 1) === k ? run + 1 : 1) : 0; prev = k; hit(3, run, on);
    } else { run = 0; prev = null; }
    mon[ym] = (mon[ym] || 0) + (r.s || 0); hit(4, mon[ym], on);
    ['s', 'w', 'b'].forEach((f, i) => { tot[f] += r[f] || 0; hit(5 + i, tot[f], on); });
  }
  return BADGES.map(([name, f, lim, unit], i) => ({ name, f, lim, unit, best: best[i], dates: dates[i], level: dates[i].filter(Boolean).length }));
}
function badgesView() {
  const all = badgeData(), got = all.reduce((a, b) => a + b.level, 0), n = v => v >= 1e6 ? nf1.format(v / 1e6).replace(',0', '') + ' mil.' : nf1.format(v).replace(',0', '');
  return `<div class="card"><div class="row"><b>Získané odznaky</b><span class="num">${got} ze ${all.length * 5}</span></div><div class="prog"><i style="width:${got / all.length / 5 * 100}%"></i></div></div><div class="badges">` + all.map(b => {
    const next = b.lim[b.level], p = next ? Math.min(1, b.best / next) : 1, c = METRICS[b.f].color;
    return `<div class="card badge ${b.level ? '' : 'no'}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43" fill="none" stroke="${c}" stroke-width="10" opacity=".22"/>${p > 0 ? `<circle cx="50" cy="50" r="43" fill="none" stroke="${c}" stroke-width="10" stroke-linecap="round" pathLength="100" stroke-dasharray="${p * 100} 200" transform="rotate(-90 50 50)"/>` : ''}<text x="50" y="62" text-anchor="middle">${b.level}</text></svg>
    <b>${b.name}</b><span>${b.level ? `${n(b.lim[b.level - 1])} ${b.unit}<br>${b.dates[b.level - 1]}` : 'zatím bez odznaku'}</span><small>${next ? `Další: ${n(next)} ${b.unit}` : 'Nejvyšší stupeň'}</small></div>`;
  }).join('') + `</div><p class="muted">Číslo v kroužku je získaný stupeň z pěti. Kroužek ukazuje, jak blízko byl tvůj nejlepší výkon dalšímu stupni.</p>`;
}
